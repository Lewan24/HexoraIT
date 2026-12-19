using System.Text.Json;
using System.Text.RegularExpressions;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed record MailTemplate(string Subject, string Body);
public sealed record PolicyInput(Dictionary<string, string> Rules, Dictionary<string, MailTemplate> Templates,
    int ExpiryWarningDays, int? ClientReminderDays = null);

public static class NotificationRules
{
    internal const string TaskReminder = "client_task_reminder";
    internal const string IncidentReminder = "client_incident_reminder";

    internal static readonly Dictionary<string, string> Defaults = new()
    {
        ["client_task_closed"] = "reporter", ["client_incident_closed"] = "reporter",
        ["client_task_created"] = "caretakers", ["client_task_updated"] = "off",
        [TaskReminder] = "caretakers", [IncidentReminder] = "caretakers",
        ["task_created"] = "off", ["task_status_changed"] = "off", ["task_due"] = "off",
        ["incident_created"] = "managers", ["incident_status_changed"] = "off",
        ["project_created"] = "off", ["role_membership_changed"] = "managers",
        ["license_expiring"] = "managers", ["contract_expiring"] = "managers",
        ["warranty_expiring"] = "managers", ["article_review"] = "off",
        ["plan_due"] = "off", ["asset_unavailable"] = "off",
        ["authentication_failed"] = "admins", ["ip_banned"] = "admins",
        ["security_probe_detected"] = "admins", ["archive_reauthentication_failed"] = "admins"
    };

    internal static bool Security(string key) => Defaults.GetValueOrDefault(key) == "admins";

    internal static bool ValidRule(string key, string? value, bool global) =>
        Defaults.ContainsKey(key) && (Security(key)
            ? global && (value is "off" or "admins" || Selected(value).Length > 0)
            : Defaults[key] == "reporter" ? value is "off" or "reporter"
            : value is "off" or "owners" or "managers" ||
              key != "role_membership_changed" && value is "team" or "caretakers");

    internal static Guid[] Selected(string? rule)
    {
        if (rule?.StartsWith("selected:", StringComparison.Ordinal) != true) return [];
        var ids = rule[9..].Split(',');
        return ids.All(id => Guid.TryParseExact(id, "D", out _)) ? ids.Select(Guid.Parse).Distinct().ToArray() : [];
    }

    internal static async Task<NotificationPolicy> ReadAsync(AppDbContext db, CancellationToken ct) =>
        await db.NotificationPolicies.AsNoTracking().SingleOrDefaultAsync(x => x.Id == 1, ct) ?? new();

    internal static Dictionary<string, string> Global(NotificationPolicy policy, bool includeSecurity = false)
    {
        var saved = JsonSerializer.Deserialize<Dictionary<string, string>>(policy.RulesJson)!;
        return Defaults.Where(x => includeSecurity || !Security(x.Key))
            .ToDictionary(x => x.Key, x => saved.GetValueOrDefault(x.Key, x.Value));
    }

    internal static Dictionary<string, string> Overrides(OrganizationNotificationSettings? settings)
    {
        if (settings is null) return [];
        if (settings.OverridesJson is not null)
            return JsonSerializer.Deserialize<Dictionary<string, string>>(settings.OverridesJson)!;
        // Preserve the six preferences saved before per-event inheritance was available.
        return LegacyOverrides(new(settings.LicenseExpiring, settings.ClientTaskCreated, settings.IncidentCreated,
            settings.ContractExpiring, settings.WarrantyExpiring, settings.RoleOrMembershipChanged));
    }

    internal static Dictionary<string, string> LegacyOverrides(UpdateOrganizationNotificationSettingsDto input)
    {
        var rules = new Dictionary<string, string>();
        void Add(string key, bool? enabled)
        {
            if (enabled.HasValue) rules[key] = enabled.Value ? Defaults[key] : "off";
        }
        Add("client_task_created", input.ClientTaskCreated);
        Add("incident_created", input.IncidentCreated);
        Add("license_expiring", input.LicenseExpiring);
        Add("contract_expiring", input.ContractExpiring);
        Add("warranty_expiring", input.WarrantyExpiring);
        Add("role_membership_changed", input.RoleOrMembershipChanged);
        return rules;
    }

    internal static int Days(NotificationPolicy policy, OrganizationNotificationSettings? local) =>
        local is null || local.InheritExpiryDays ? policy.ExpiryWarningDays : local.ExpiryWarningDays;

    internal static MailTemplate DefaultTemplate(string key) => key switch
    {
        TaskReminder => new("[{organization}] Zadanie klienta czeka na podjęcie · {subject}",
            "{message}\n\nOtwórz Zadania i przypisz osobę odpowiedzialną lub zmień status na „W toku”.\n\n{organization} · {time} UTC"),
        IncidentReminder => new("[{organization}] Incydent klienta czeka na reakcję · {subject}",
            "{message}\n\nOtwórz Incydenty i rozpocznij obsługę zgłoszenia.\n\n{organization} · {time} UTC"),
        _ when Security(key) => new("[HexoraIT] {subject}", "{message}\nIP: {ip}\nKonto: {account}\nUTC: {time}"),
        _ => new("[{organization}] {subject}", "{message}\n\n{organization} · {time} UTC")
    };

    internal static Dictionary<string, MailTemplate> Templates(NotificationPolicy policy) =>
        JsonSerializer.Deserialize<Dictionary<string, MailTemplate>>(policy.TemplatesJson)!;

    private static readonly Regex Token = new(@"\{(subject|message|organization|time|ip|account)\}", RegexOptions.CultureInvariant);

    internal static bool ValidTemplate(string key, MailTemplate? template)
    {
        if (!Defaults.ContainsKey(key) || template is null || string.IsNullOrWhiteSpace(template.Subject) ||
            template.Subject.Length > 200 || template.Subject.Any(char.IsControl) ||
            string.IsNullOrWhiteSpace(template.Body) || template.Body.Length > 8000 || template.Body.Contains('\0')) return false;
        bool ValidField(string text) => Token.Replace(text, "").IndexOfAny(['{', '}']) < 0 &&
            (Security(key) || !text.Contains("{ip}") && !text.Contains("{account}"));
        return ValidField(template.Subject) && ValidField(template.Body);
    }

    internal static MailTemplate Render(NotificationPolicy policy, string key, string subject, string message,
        string? organization = null, string? ip = null, string? account = null, DateTime? time = null)
    {
        var template = Templates(policy).GetValueOrDefault(key, DefaultTemplate(key));
        string Fill(string text) => Token.Replace(text, match => match.Groups[1].Value switch
        {
            "subject" => subject, "message" => message, "organization" => organization ?? "HexoraIT",
            "ip" => ip ?? "—", "account" => account ?? "—", _ => (time ?? DateTime.UtcNow).ToString("yyyy-MM-dd HH:mm:ss")
        });
        return new(AuditCapture.Clean(Fill(template.Subject), 250), Fill(template.Body));
    }
}
