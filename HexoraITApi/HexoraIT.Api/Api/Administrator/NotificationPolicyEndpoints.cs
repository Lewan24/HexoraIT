using HexoraITApi.Domain.Entities;
using System.Text.Json;
using HexoraITApi.Application;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.Administrator;

public static class NotificationPolicyEndpoints
{
    private static IQueryable<User> Administrators(AppDbContext db) =>
        db.Users.Where(u => u.SystemRole == SystemRole.Admin && u.IsActive && !u.IsBlocked && u.EmailConfirmed);

    public static void MapNotificationPolicy(this RouteGroupBuilder group)
    {
        group.MapGet("/policy", async (AppDbContext db, CancellationToken ct) =>
        {
            var policy = await NotificationRules.ReadAsync(db, ct);
            return Results.Ok(new
            {
                Administrators = await Administrators(db).OrderBy(u => u.DisplayName)
                    .Select(u => new { u.Id, u.DisplayName, u.Email }).ToListAsync(ct),
                policy.ExpiryWarningDays,
                policy.ClientReminderDays,
                Rules = NotificationRules.Global(policy, true),
                Templates = NotificationRules.Templates(policy),
                Presets = NotificationRules.Defaults.Keys.ToDictionary(k => k, NotificationRules.DefaultTemplate)
            });
        });

        group.MapPut("/policy", async (PolicyInput input, AppDbContext db, SecurityAuditLogger audit, CancellationToken ct) =>
        {
            if (input.ExpiryWarningDays is < 1 or > 365 || input.ClientReminderDays is < 1 or > 365 ||
                input.Rules is null || input.Templates is null ||
                input.Rules.Any(r => !NotificationRules.ValidRule(r.Key, r.Value, true)) ||
                input.Templates.Any(t => !NotificationRules.ValidTemplate(t.Key, t.Value)))
                return Results.BadRequest("Invalid notification policy or template.");
            var ids = input.Rules.Values.SelectMany(NotificationRules.Selected).Distinct().ToArray();
            if (ids.Length > 0 && await Administrators(db).CountAsync(u => ids.Contains(u.Id), ct) != ids.Length)
                return Results.BadRequest("Invalid administrator selection.");
            var policy = await db.NotificationPolicies.SingleOrDefaultAsync(x => x.Id == 1, ct);
            if (policy is null) db.NotificationPolicies.Add(policy = new());
            policy.ExpiryWarningDays = input.ExpiryWarningDays;
            if (input.ClientReminderDays is int days) policy.ClientReminderDays = days;
            policy.RulesJson = JsonSerializer.Serialize(input.Rules);
            policy.TemplatesJson = JsonSerializer.Serialize(input.Templates);
            await db.SaveChangesAsync(ct);
            audit.Events.Add(new() { EventType = "notification_policy_changed", Severity = "warning" });
            return Results.NoContent();
        }).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(524288));
    }
}
