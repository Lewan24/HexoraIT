using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using System.Net.Sockets;
using System.Text.Json;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application;

public enum EmailDeliveryResult { Sent, Disabled, InvalidHost, DnsFailure, ConnectionFailed, TlsFailed, AuthenticationFailed, AuthenticationInterrupted, MissingCredentials, Failed }

public interface IEmailSender
{
    Task<EmailDeliveryResult> DeliverAsync(string recipient, string subject, string textBody, CancellationToken token = default, EmailPresentation? presentation = null);

    async Task<bool> SendAsync(string recipient, string subject, string textBody, CancellationToken token = default, EmailPresentation? presentation = null) =>
        await DeliverAsync(recipient, subject, textBody, token, presentation) == EmailDeliveryResult.Sent;
}

internal static class SmtpHost
{
    public static bool IsGmail(string host) => host.TrimEnd('.').Equals("smtp.gmail.com", StringComparison.OrdinalIgnoreCase);

    public const string Error = "Check the SMTP host and port. Example: smtp.gmail.com with port 587.";

    public static string? Normalize(string value, int port)
    {
        var host = value.Trim();
        if (host.StartsWith("smtp://", StringComparison.OrdinalIgnoreCase)) host = host[7..];
        if (host.EndsWith('/')) host = host[..^1];
        if (host.EndsWith($":{port}", StringComparison.Ordinal) && host.Count(c => c == ':') == 1)
            host = host[..host.LastIndexOf(':')];

        return Uri.CheckHostName(host) switch
        {
            UriHostNameType.Dns or UriHostNameType.IPv4 => host,
            UriHostNameType.IPv6 => host.Trim('[', ']'),
            _ => null
        };
    }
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
    public async Task<EmailDeliveryResult> DeliverAsync(string recipient, string subject, string textBody, CancellationToken token = default, EmailPresentation? presentation = null)
    {
        var settings = await db.GlobalEmailSettings.AsNoTracking().SingleOrDefaultAsync(x => x.Id == 1, token);
        if (settings is null || !settings.Enabled || string.IsNullOrWhiteSpace(settings.Host) ||
            string.IsNullOrWhiteSpace(settings.FromAddress)) return EmailDeliveryResult.Disabled;

        var host = SmtpHost.Normalize(settings.Host, settings.Port);
        if (host is null)
        {
            logger.LogError("Invalid SMTP host or conflicting port in email settings.");
            return EmailDeliveryResult.InvalidHost;
        }

        var mode = SecurityMode(host, settings.Port, settings.UseTls);
        var gmail = SmtpHost.IsGmail(host);
        if (gmail && (string.IsNullOrWhiteSpace(settings.Username) || settings.EncryptedPassword is not { Length: > 0 }))
            return EmailDeliveryResult.MissingCredentials;
        var stage = "prepare";
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        var ct = timeout.Token;
        try
        {
            using var message = new MimeMessage { Subject = subject, Body = EmailLayout.Create(subject, textBody, presentation) };
            message.From.Add(new MailboxAddress(settings.FromName, settings.FromAddress));
            message.To.Add(MailboxAddress.Parse(recipient));
            using var client = new SmtpClient { Timeout = 15_000 };
            stage = "connect";
            await client.ConnectAsync(host, settings.Port, mode, ct);
            if (!string.IsNullOrWhiteSpace(settings.Username))
            {
                stage = "credentials";
                var password = settings.EncryptedPassword is null ? "" : secrets.Unprotect(settings.EncryptedPassword);
                stage = "authenticate";
                if (gmail)
                    await AuthenticateGmailAsync(client, settings.Username, password, ct);
                else
                    await client.AuthenticateAsync(settings.Username, password, ct);
            }
            stage = "send";
            await client.SendAsync(message, ct);
            // A missing QUIT response cannot undo acceptance of the message.
            stage = "disconnect";
            await client.DisconnectAsync(true, ct);
            return EmailDeliveryResult.Sent;
        }
        catch (Exception exception) when (IsDnsFailure(exception))
        {
            logger.LogError(exception, "Cannot resolve SMTP server {SmtpHost} on port {SmtpPort}. Check the saved host and API DNS settings.", host, settings.Port);
            return EmailDeliveryResult.DnsFailure;
        }
        catch (Exception exception) when (exception is IOException or SocketException or MailKit.ProtocolException
            or MailKit.CommandException or MailKit.Security.AuthenticationException or SslHandshakeException
            or System.Security.Authentication.AuthenticationException or MimeKit.ParseException
            or NotSupportedException or InvalidOperationException or FormatException or ArgumentException
            or System.Security.Cryptography.CryptographicException or TimeoutException or OperationCanceledException)
        {
            if (stage == "disconnect") return EmailDeliveryResult.Sent;
            token.ThrowIfCancellationRequested();
            // SMTP replies can contain mailbox addresses. Log codes, never the protocol transcript.
            logger.LogError("SMTP {Stage} failed via {Host}:{Port} ({Mode}). Error: {Error}, cause: {Cause}, SMTP status: {Status}.",
                stage, host, settings.Port, mode, exception.GetType().Name, exception.GetBaseException().GetType().Name,
                exception.GetBaseException() is SmtpCommandException command ? (int?)command.StatusCode : null);
            return stage switch
            {
                "connect" when exception is SslHandshakeException or NotSupportedException => EmailDeliveryResult.TlsFailed,
                "connect" => EmailDeliveryResult.ConnectionFailed,
                "authenticate" when exception is SmtpProtocolException or IOException or SocketException
                    or OperationCanceledException or TimeoutException => EmailDeliveryResult.AuthenticationInterrupted,
                "authenticate" => EmailDeliveryResult.AuthenticationFailed,
                _ => EmailDeliveryResult.Failed
            };
        }
    }

    internal static bool IsDnsFailure(Exception exception) => exception.GetBaseException() is SocketException
        { SocketErrorCode: SocketError.HostNotFound or SocketError.TryAgain or SocketError.NoData or SocketError.NoRecovery };

    internal static SecureSocketOptions SecurityMode(string host, int port, bool useTls) =>
        port == 465 ? SecureSocketOptions.SslOnConnect :
        useTls || SmtpHost.IsGmail(host)
            ? SecureSocketOptions.StartTls : SecureSocketOptions.None;

    internal static Task AuthenticateGmailAsync(SmtpClient client, string username, string password, CancellationToken ct)
    {
        // Google displays app passwords as four groups. Preserve all other passwords verbatim.
        var compact = string.Concat(password.Where(c => !char.IsWhiteSpace(c)));
        if (compact.Length == 16 && compact.All(char.IsAsciiLetterOrDigit)) password = compact;

        // A second AUTH after rejection can lose the original SMTP reply if the server closes the session.
        var mechanism = client.AuthenticationMechanisms.Contains("PLAIN") ? "PLAIN" : "LOGIN";
        if (!client.AuthenticationMechanisms.Contains(mechanism))
            throw new NotSupportedException("SMTP password authentication is unavailable.");
        // The credentials overload retains the numeric SMTP status in the inner exception.
        client.AuthenticationMechanisms.IntersectWith([mechanism]);
        return client.AuthenticateAsync(username, password, ct);
    }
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
            "incident_created" or "incident_status_changed" or NotificationRules.IncidentReminder => "incidents",
            "license_expiring" => "licenses", "contract_expiring" => "contracts", "warranty_expiring" => "warranty",
            "plan_due" => "plans", "asset_unavailable" => "assets",
            "article_review" => "knowledge", "project_created" => "projects",
            "role_membership_changed" => "settings", _ => "tasks"
        };
        var members = db.UserOrganizations.Where(m => m.OrganizationId == organizationId);
        if (audience == "reporter" && resourceId.HasValue)
        {
            var reporter = eventType == "client_task_closed"
                ? await db.Tasks.Where(t => t.OrganizationId == organizationId && t.Id == resourceId && t.Status == WorkTaskStatus.Done)
                    .Select(t => t.CreatedByUserId).SingleOrDefaultAsync(token)
                : await db.Incidents.Where(i => i.OrganizationId == organizationId && i.Id == resourceId && i.Status == IncidentStatus.Closed)
                    .Select(i => i.CreatedByUserId).SingleOrDefaultAsync(token);
            if (reporter is null) return false;
            var email = await members.Where(m => m.UserId == reporter && m.User.SystemRole == SystemRole.Client &&
                m.User.IsActive && !m.User.IsBlocked && m.User.EmailConfirmed).Select(m => m.User.Email).SingleOrDefaultAsync(token);
            var notice = NotificationRules.Render(policy, eventType, subject, message, org);
            return email != null && await sender.SendAsync(email, notice.Subject, notice.Body, token);
        }
        if (NotificationRules.Defaults[eventType] == "reporter") return false;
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
        var presentation = eventType is NotificationRules.TaskReminder or NotificationRules.IncidentReminder
            ? new EmailPresentation(EmailKind.ClientReminder) : null;
        foreach (var recipient in recipients)
            delivered &= await sender.SendAsync(recipient, mail.Subject, mail.Body, token, presentation);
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
        var host = SmtpHost.Normalize(dto.Host, dto.Port);
        if (dto.Enabled && host is null) return new(StatusCodes.Status400BadRequest, SmtpHost.Error);
        var x = await db.GlobalEmailSettings.SingleOrDefaultAsync(s => s.Id == 1, token) ?? new();
        x.Enabled = dto.Enabled; x.Host = host ?? dto.Host.Trim(); x.Port = dto.Port;
        x.UseTls = dto.UseTls;
        x.Username = dto.Username.Trim(); x.FromAddress = dto.FromAddress.Trim(); x.FromName = dto.FromName.Trim(); x.UpdatedAt = DateTime.UtcNow;
        if (dto.Password is not null) x.EncryptedPassword = dto.Password.Length == 0 ? null : secrets.Protect(dto.Password);
        if (db.Entry(x).State == EntityState.Detached) db.GlobalEmailSettings.Add(x);
        await db.SaveChangesAsync(token);
        return new(StatusCodes.Status200OK, ToDto(x));
    }

    public async Task<ApiOperationResult> SendTestAsync(TestEmailDto dto, CancellationToken token = default) =>
        (await sender.DeliverAsync(dto.Recipient.Trim(), "Poczta HexoraIT działa poprawnie",
            "Wiadomość testowa dotarła na wskazany adres. Serwer SMTP jest gotowy do wysyłania powiadomień.", token, new(EmailKind.Test))) switch
        {
            EmailDeliveryResult.Sent => new(StatusCodes.Status204NoContent),
            EmailDeliveryResult.InvalidHost => new(StatusCodes.Status400BadRequest, SmtpHost.Error),
            EmailDeliveryResult.ConnectionFailed => new(503, "SMTP connection failed. Check outbound access and the SMTP port."),
            EmailDeliveryResult.TlsFailed => new(503, "SMTP TLS negotiation failed. Check the port and certificate."),
            EmailDeliveryResult.AuthenticationFailed => new(503, "SMTP login failed. For Gmail, check the full email address and app password."),
            EmailDeliveryResult.AuthenticationInterrupted => new(503, "SMTP login was interrupted without a final reply. Check the API logs."),
            EmailDeliveryResult.MissingCredentials => new(400, "Enter the full Gmail address and Google app password."),
            EmailDeliveryResult.DnsFailure => new(StatusCodes.Status503ServiceUnavailable, "Cannot resolve the SMTP server. Check the saved host and DNS on the API server."),
            EmailDeliveryResult.Disabled => new(StatusCodes.Status400BadRequest, "Email is disabled or incomplete."),
            _ => new(StatusCodes.Status503ServiceUnavailable, "Email delivery failed.")
        };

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
            defaults, rules, x?.InheritExpiryDays ?? true, policy.ExpiryWarningDays,
            x?.ClientReminderDays, policy.ClientReminderDays));
    }

    public async Task<ApiOperationResult> UpdateOrganizationAsync(Guid organizationId, UpdateOrganizationNotificationSettingsDto dto, CancellationToken token = default)
    {
        if (await currentUser.GetRoleAsync(organizationId) is not (OrgRole.Admin or OrgRole.Owner) ||
            !await db.Organizations.AnyAsync(o => o.Id == organizationId && !o.IsArchived, token))
            return new(StatusCodes.Status403Forbidden);
        var x = await db.OrganizationNotificationSettings.SingleOrDefaultAsync(s => s.OrganizationId == organizationId, token) ?? new() { OrganizationId = organizationId };
        if (dto.Rules?.Any(r => !NotificationRules.ValidRule(r.Key, r.Value, false)) == true) return new(400);
        x.OverridesJson = JsonSerializer.Serialize(dto.Rules ?? NotificationRules.LegacyOverrides(dto));
        x.InheritExpiryDays = dto.InheritExpiryDays;
        x.ClientReminderDays = dto.ClientReminderDays;
        x.ExpiryWarningDays = dto.ExpiryWarningDays;
        x.UpdatedAt = DateTime.UtcNow;
        if (db.Entry(x).State == EntityState.Detached) db.OrganizationNotificationSettings.Add(x);
        await db.SaveChangesAsync(token);
        return new(StatusCodes.Status204NoContent);
    }

    private static GlobalEmailSettingsDto ToDto(GlobalEmailSettings x) => new(x.Enabled, x.Host, x.Port, x.UseTls, x.Username,
        x.EncryptedPassword is { Length: > 0 }, x.FromAddress, x.FromName);
}
