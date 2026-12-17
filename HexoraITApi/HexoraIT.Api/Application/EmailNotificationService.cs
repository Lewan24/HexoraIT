using System.Net;
using System.Net.Mail;
using System.Text.Json;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application;

public interface IEmailSender
{
    Task<bool> SendAsync(string recipient, string subject, string textBody, CancellationToken token = default);
}

public interface IEmailSecretProtector
{
    byte[] Protect(string value);
    string Unprotect(byte[] value);
}

public sealed class EmailSecretProtector(IDataProtectionProvider provider) : IEmailSecretProtector
{
    private readonly IDataProtector protector = provider.CreateProtector("HexoraIT.EmailCredentials.v1");
    public byte[] Protect(string value) => protector.Protect(System.Text.Encoding.UTF8.GetBytes(value));
    public string Unprotect(byte[] value) => System.Text.Encoding.UTF8.GetString(protector.Unprotect(value));
}

public sealed class SmtpEmailSender(
    AppDbContext db,
    IEmailSecretProtector secrets,
    ILogger<SmtpEmailSender> logger) : IEmailSender
{
    public async Task<bool> SendAsync(string recipient, string subject, string textBody, CancellationToken token = default)
    {
        var settings = await db.GlobalEmailSettings.AsNoTracking().SingleOrDefaultAsync(x => x.Id == 1, token);
        if (settings is null || !settings.Enabled || string.IsNullOrWhiteSpace(settings.Host) ||
            string.IsNullOrWhiteSpace(settings.FromAddress)) return false;

        try
        {
            using var message = new MailMessage
            {
                From = new MailAddress(settings.FromAddress, settings.FromName),
                Subject = subject,
                Body = textBody,
                IsBodyHtml = false
            };
            message.To.Add(new MailAddress(recipient));
            using var client = new SmtpClient(settings.Host, settings.Port)
            {
                EnableSsl = settings.UseTls,
                DeliveryMethod = SmtpDeliveryMethod.Network,
                Timeout = 15_000,
                UseDefaultCredentials = false,
                Credentials = string.IsNullOrWhiteSpace(settings.Username)
                    ? null
                    : new NetworkCredential(settings.Username,
                        settings.EncryptedPassword is null ? "" : secrets.Unprotect(settings.EncryptedPassword))
            };
            await client.SendMailAsync(message, token);
            return true;
        }
        catch (Exception exception) when (exception is SmtpException or InvalidOperationException or FormatException or System.Security.Cryptography.CryptographicException)
        {
            logger.LogError(exception, "Email delivery to {RecipientDomain} failed.", RecipientDomain(recipient));
            return false;
        }
    }

    private static string RecipientDomain(string recipient) => recipient.Contains('@') ? recipient[(recipient.IndexOf('@') + 1)..] : "invalid";
}

public interface INotificationService
{
    Task<bool> NotifyAsync(Guid organizationId, string eventType, string subject, string message,
        CancellationToken token = default, Guid? resourceId = null);
}

public sealed class NotificationService(AppDbContext db, IEmailSender sender) : INotificationService
{
    public async Task<bool> NotifyAsync(Guid organizationId, string eventType, string subject, string message,
        CancellationToken token = default, Guid? resourceId = null)
    {
        if (NotificationRules.Security(eventType) || !NotificationRules.Defaults.ContainsKey(eventType) ||
            !await db.GlobalEmailSettings.AnyAsync(x => x.Id == 1 && x.Enabled, token)) return false;
        var policy = await NotificationRules.ReadAsync(db, token);
        var settings = await db.OrganizationNotificationSettings.AsNoTracking()
            .SingleOrDefaultAsync(x => x.OrganizationId == organizationId, token);
        var audience = NotificationRules.Overrides(settings).GetValueOrDefault(eventType, NotificationRules.Global(policy)[eventType]);
        if (audience == "off") return false;
        var org = await db.Organizations.Where(o => o.Id == organizationId && !o.IsArchived && !o.IsDeleted)
            .Select(o => o.Name).SingleOrDefaultAsync(token);
        if (org is null) return false;

        var module = eventType switch
        {
            "incident_created" or "incident_status_changed" => "incidents",
            "license_expiring" => "licenses", "contract_expiring" => "contracts", "warranty_expiring" => "warranty",
            "plan_due" => "plans", "asset_unavailable" => "assets",
            "article_review" => "knowledge", "project_created" => "projects",
            "role_membership_changed" => "settings", _ => "tasks"
        };
        var members = db.UserOrganizations.Where(m => m.OrganizationId == organizationId);
        var staff = await members.Where(m => m.User.SystemRole != SystemRole.Client &&
                m.User.IsActive && !m.User.IsBlocked && m.User.EmailConfirmed)
            .Where(m => m.CustomRoleId == null || db.RolePermissions
                .Where(p => p.RoleId == m.CustomRoleId && p.Resource == module &&
                    (p.ResourceId == resourceId || p.ResourceId == Guid.Empty))
                .OrderByDescending(p => p.ResourceId != Guid.Empty).Select(p => p.CanRead).FirstOrDefault())
            .Select(m => new { m.UserId, m.User.Email, m.Role, m.CustomRoleId }).ToListAsync(token);
        var managers = staff.Where(m => m.CustomRoleId == null && m.Role >= OrgRole.Admin);
        var targets = audience switch
        {
            "team" => staff.AsEnumerable(), "owners" => managers.Where(m => m.Role == OrgRole.Owner),
            _ => managers
        };
        if (audience == "caretakers")
        {
            var cards = await members.Where(m => m.User.SystemRole == SystemRole.Client && m.SupportCardJson != null)
                .Select(m => m.SupportCardJson!).Distinct().ToListAsync(token);
            var ids = cards.Select(card => JsonSerializer.Deserialize<SupportCardDto>(card)?.CaretakerId).ToHashSet();
            var caretakers = staff.Where(m => ids.Contains(m.UserId)).ToList();
            if (caretakers.Count > 0) targets = caretakers;
        }
        var mail = NotificationRules.Render(policy, eventType, subject, message, org);
        var recipients = targets.Select(m => m.Email).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var delivered = recipients.Count > 0;
        foreach (var recipient in recipients)
            delivered &= await sender.SendAsync(recipient, mail.Subject, mail.Body, token);
        return delivered;
    }
}

public interface IEmailSettingsService
{
    Task<ApiOperationResult> GetGlobalAsync(CancellationToken token = default);
    Task<ApiOperationResult> UpdateGlobalAsync(UpdateGlobalEmailSettingsDto dto, CancellationToken token = default);
    Task<ApiOperationResult> SendTestAsync(TestEmailDto dto, CancellationToken token = default);
    Task<ApiOperationResult> GetOrganizationAsync(Guid organizationId, CancellationToken token = default);
    Task<ApiOperationResult> UpdateOrganizationAsync(Guid organizationId, UpdateOrganizationNotificationSettingsDto dto, CancellationToken token = default);
}

public sealed class EmailSettingsService(AppDbContext db, IEmailSecretProtector secrets, IEmailSender sender,
    ICurrentUserContext currentUser) : IEmailSettingsService
{
    public async Task<ApiOperationResult> GetGlobalAsync(CancellationToken token = default)
    {
        var x = await db.GlobalEmailSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Id == 1, token) ?? new();
        return new(StatusCodes.Status200OK, ToDto(x));
    }

    public async Task<ApiOperationResult> UpdateGlobalAsync(UpdateGlobalEmailSettingsDto dto, CancellationToken token = default)
    {
        if (dto.Enabled && (string.IsNullOrWhiteSpace(dto.Host) || string.IsNullOrWhiteSpace(dto.FromAddress)))
            return new(StatusCodes.Status400BadRequest, "Host and from address are required when email is enabled.");
        var x = await db.GlobalEmailSettings.SingleOrDefaultAsync(s => s.Id == 1, token) ?? new();
        x.Enabled = dto.Enabled; x.Host = dto.Host.Trim(); x.Port = dto.Port; x.UseTls = dto.UseTls;
        x.Username = dto.Username.Trim(); x.FromAddress = dto.FromAddress.Trim(); x.FromName = dto.FromName.Trim(); x.UpdatedAt = DateTime.UtcNow;
        if (dto.Password is not null) x.EncryptedPassword = dto.Password.Length == 0 ? null : secrets.Protect(dto.Password);
        if (db.Entry(x).State == EntityState.Detached) db.GlobalEmailSettings.Add(x);
        await db.SaveChangesAsync(token);
        return new(StatusCodes.Status200OK, ToDto(x));
    }

    public async Task<ApiOperationResult> SendTestAsync(TestEmailDto dto, CancellationToken token = default) =>
        await sender.SendAsync(dto.Recipient.Trim(), "HexoraIT email test", "Your HexoraIT email configuration is working.", token)
            ? new(StatusCodes.Status204NoContent)
            : new(StatusCodes.Status503ServiceUnavailable, "Email is disabled, incomplete, or delivery failed.");

    public async Task<ApiOperationResult> GetOrganizationAsync(Guid organizationId, CancellationToken token = default)
    {
        if (await currentUser.GetRoleAsync(organizationId) is not (OrgRole.Admin or OrgRole.Owner) ||
            !await db.Organizations.AnyAsync(o => o.Id == organizationId && !o.IsArchived, token))
            return new(StatusCodes.Status403Forbidden);
        var x = await db.OrganizationNotificationSettings.AsNoTracking().SingleOrDefaultAsync(s => s.OrganizationId == organizationId, token);
        var available = await db.GlobalEmailSettings.AsNoTracking().AnyAsync(s => s.Id == 1 && s.Enabled, token);
        var policy = await NotificationRules.ReadAsync(db, token);
        var defaults = NotificationRules.Global(policy);
        var rules = NotificationRules.Overrides(x);
        bool Enabled(string key) => rules.GetValueOrDefault(key, defaults[key]) != "off";
        return new(StatusCodes.Status200OK, new OrganizationNotificationSettingsDto(available, Enabled("license_expiring"),
            Enabled("client_task_created"), Enabled("incident_created"), Enabled("contract_expiring"),
            Enabled("warranty_expiring"), Enabled("role_membership_changed"), NotificationRules.Days(policy, x),
            defaults, rules, x?.InheritExpiryDays ?? true, policy.ExpiryWarningDays));
    }

    public async Task<ApiOperationResult> UpdateOrganizationAsync(Guid organizationId, UpdateOrganizationNotificationSettingsDto dto, CancellationToken token = default)
    {
        if (await currentUser.GetRoleAsync(organizationId) is not (OrgRole.Admin or OrgRole.Owner) ||
            !await db.Organizations.AnyAsync(o => o.Id == organizationId && !o.IsArchived, token))
            return new(StatusCodes.Status403Forbidden);
        var x = await db.OrganizationNotificationSettings.SingleOrDefaultAsync(s => s.OrganizationId == organizationId, token) ?? new() { OrganizationId = organizationId };
        if (dto.Rules?.Any(r => !NotificationRules.ValidRule(r.Key, r.Value, false)) == true) return new(400);
        x.OverridesJson = dto.Rules is null ? null : JsonSerializer.Serialize(dto.Rules);
        x.InheritExpiryDays = dto.InheritExpiryDays;
        x.LicenseExpiring = dto.LicenseExpiring; x.ClientTaskCreated = dto.ClientTaskCreated; x.IncidentCreated = dto.IncidentCreated;
        x.ContractExpiring = dto.ContractExpiring; x.WarrantyExpiring = dto.WarrantyExpiring;
        x.RoleOrMembershipChanged = dto.RoleOrMembershipChanged; x.ExpiryWarningDays = dto.ExpiryWarningDays; x.UpdatedAt = DateTime.UtcNow;
        if (db.Entry(x).State == EntityState.Detached) db.OrganizationNotificationSettings.Add(x);
        await db.SaveChangesAsync(token);
        return new(StatusCodes.Status204NoContent);
    }

    private static GlobalEmailSettingsDto ToDto(GlobalEmailSettings x) => new(x.Enabled, x.Host, x.Port, x.UseTls, x.Username,
        x.EncryptedPassword is { Length: > 0 }, x.FromAddress, x.FromName);
}
