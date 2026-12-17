using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed class ExpiryNotificationService(IServiceScopeFactory scopeFactory, ILogger<ExpiryNotificationService> logger,
    TimeProvider? clock = null) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await ScanAsync(stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
            catch (Exception exception) { logger.LogError(exception, "Expiry notification scan failed."); }
            await Task.Delay(TimeSpan.FromHours(1), stoppingToken);
        }
    }

    internal async Task ScanAsync(CancellationToken token)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notifications = scope.ServiceProvider.GetRequiredService<INotificationService>();
        if (!await db.GlobalEmailSettings.AsNoTracking().AnyAsync(x => x.Id == 1 && x.Enabled, token)) return;
        var savedPreferences = (await db.OrganizationNotificationSettings.AsNoTracking().ToListAsync(token)).ToDictionary(x => x.OrganizationId);
        var policy = await NotificationRules.ReadAsync(db, token);
        var defaults = NotificationRules.Global(policy);
        var organizationIds = await db.Organizations.AsNoTracking().Where(x => !x.IsDeleted && !x.IsArchived).Select(x => x.Id).ToListAsync(token);
        var time = clock ?? TimeProvider.System;
        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        foreach (var org in organizationIds)
        {
            var local = savedPreferences.GetValueOrDefault(org);
            var rules = NotificationRules.Overrides(local);
            bool Enabled(string key) => rules.GetValueOrDefault(key, defaults[key]) != "off";
            var reminderDays = local?.ClientReminderDays ?? policy.ClientReminderDays;
            foreach (var key in new[] { NotificationRules.TaskReminder, NotificationRules.IncidentReminder })
            {
                if (!Enabled(key)) continue;
                try { await ClientReportReminders.SendDueAsync(db, notifications, org, key, reminderDays, time, token); }
                catch (Exception ex) when (!token.IsCancellationRequested)
                {
                    logger.LogError(ex, "Reminder scan failed for {EventType} in organization {OrganizationId}.", key, org);
                }
            }
            var lastDate = today.AddDays(NotificationRules.Days(policy, local));
            if (Enabled("license_expiring"))
                foreach (var item in await db.Licenses.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.Type != LicenseType.Perpetual && x.ExpiryDate >= today && x.ExpiryDate <= lastDate)
                    .Select(x => new { x.Id, x.Name, x.ExpiryDate }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "license_expiring", item.Id, item.ExpiryDate,
                        "Wygasająca licencja", $"Licencja „{item.Name}” wygasa {item.ExpiryDate:yyyy-MM-dd}.", token);
            if (Enabled("contract_expiring"))
                foreach (var item in await db.Contracts.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.EndDate >= today && x.EndDate <= lastDate).Select(x => new { x.Id, x.Name, x.EndDate }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "contract_expiring", item.Id, item.EndDate,
                        "Koniec umowy", $"Umowa „{item.Name}” kończy się {item.EndDate:yyyy-MM-dd}.", token);
            if (Enabled("warranty_expiring"))
                foreach (var item in await db.WarrantyItems.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.WarrantyEndDate >= today && x.WarrantyEndDate <= lastDate)
                    .Select(x => new { x.Id, x.Name, x.WarrantyEndDate }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "warranty_expiring", item.Id, item.WarrantyEndDate,
                        "Koniec gwarancji", $"Gwarancja „{item.Name}” wygasa {item.WarrantyEndDate:yyyy-MM-dd}.", token);
            if (Enabled("task_due"))
                foreach (var item in await db.Tasks.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.Status != WorkTaskStatus.Done && x.DueDate >= today && x.DueDate <= lastDate)
                    .Select(x => new { x.Id, x.Title, x.DueDate }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "task_due", item.Id, item.DueDate,
                        "Termin zadania", $"Termin zadania „{item.Title}” upływa {item.DueDate:yyyy-MM-dd}.", token);
            if (Enabled("plan_due"))
                foreach (var item in await db.Plans.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.Status != PlanStatus.Completed && x.Status != PlanStatus.Cancelled &&
                    x.TargetDate >= today && x.TargetDate <= lastDate)
                    .Select(x => new { x.Id, x.Title, x.TargetDate }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "plan_due", item.Id, item.TargetDate,
                        "Termin realizacji planu", $"Termin planu „{item.Title}” upływa {item.TargetDate:yyyy-MM-dd}.", token);
            if (Enabled("article_review"))
                foreach (var item in await db.KnowledgeArticles.IgnoreQueryFilters().Where(x => x.OrganizationId == org &&
                    x.State == "published" && x.NextReview >= today && x.NextReview <= lastDate)
                    .Select(x => new { x.Id, x.Title, x.NextReview }).ToListAsync(token))
                    await SendOnceAsync(db, notifications, org, "article_review", item.Id, item.NextReview!.Value,
                        "Przegląd artykułu", $"Artykuł „{item.Title}” wymaga przeglądu do {item.NextReview:yyyy-MM-dd}.", token);
        }
    }

    private static async Task SendOnceAsync(AppDbContext db, INotificationService notifications, Guid organizationId,
        string eventType, Guid resourceId, DateOnly effectiveDate, string subject, string body, CancellationToken token)
    {
        if (await db.NotificationDeliveries.AnyAsync(x => x.OrganizationId == organizationId && x.EventType == eventType &&
            x.ResourceId == resourceId && x.EffectiveDate == effectiveDate, token)) return;
        if (!await notifications.NotifyAsync(organizationId, eventType, subject, body, token, resourceId)) return;
        db.NotificationDeliveries.Add(new NotificationDelivery { OrganizationId = organizationId, EventType = eventType, ResourceId = resourceId, EffectiveDate = effectiveDate });
        await db.SaveChangesAsync(token);
    }
}
