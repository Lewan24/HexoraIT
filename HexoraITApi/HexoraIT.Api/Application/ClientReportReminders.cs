using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

internal static class ClientReportReminders
{
    private sealed class Report
    {
        public Guid Id { get; init; }
        public required string Title { get; init; }
        public string? Author { get; init; }
        public DateTime CreatedAt { get; init; }
    }

    internal static async Task SendDueAsync(AppDbContext db, INotificationService notifications, Guid org,
        string key, int days, TimeProvider clock, CancellationToken token)
    {
        var cutoff = clock.GetUtcNow().UtcDateTime.AddDays(-days);
        var clients = db.UserOrganizations.Where(m => m.OrganizationId == org && m.User.SystemRole == SystemRole.Client)
            .Select(m => (Guid?)m.UserId);
        var recent = db.NotificationDeliveries.Where(d => d.OrganizationId == org && d.EventType == key && d.SentAt > cutoff)
            .Select(d => d.ResourceId);
        // The background worker has no current user. Scope both queries explicitly to the active organization.
        IQueryable<Report> due = key switch
        {
            NotificationRules.TaskReminder => db.Tasks.IgnoreQueryFilters()
                .Where(t => t.OrganizationId == org && t.Status == WorkTaskStatus.Todo && !t.ClientEditLocked &&
                    string.IsNullOrWhiteSpace(t.Assignee) && t.CreatedAt <= cutoff && clients.Contains(t.CreatedByUserId) &&
                    !recent.Contains(t.Id))
                .Select(t => new Report { Id = t.Id, Title = t.Title, Author = t.CreatedByName, CreatedAt = t.CreatedAt }),
            NotificationRules.IncidentReminder => db.Incidents.IgnoreQueryFilters()
                .Where(i => i.OrganizationId == org && i.Status == IncidentStatus.Open && !i.ClientEditLocked &&
                    i.CreatedAt <= cutoff && clients.Contains(i.CreatedByUserId) && !recent.Contains(i.Id))
                .Select(i => new Report { Id = i.Id, Title = i.Title, Author = i.CreatedByName, CreatedAt = i.CreatedAt!.Value }),
            _ => throw new ArgumentOutOfRangeException(nameof(key))
        };

        foreach (var id in await due.Select(r => r.Id).ToListAsync(token))
        {
            // Serialize competing replicas for this report, then recheck eligibility after earlier SMTP sends.
            await using var tx = db.Database.IsNpgsql() ? await db.Database.BeginTransactionAsync(token) : null;
            if (tx is not null)
            {
                var lockKey = BitConverter.ToInt64(id.ToByteArray());
                if (!await db.Database.SqlQuery<bool>($"SELECT pg_try_advisory_xact_lock({lockKey}) AS \"Value\"")
                    .SingleAsync(token)) continue;
            }
            var report = await due.SingleOrDefaultAsync(r => r.Id == id, token);
            if (report is null) continue;
            var elapsed = (clock.GetUtcNow().UtcDateTime - report.CreatedAt).Days;
            var body = $"Zgłoszenie „{report.Title}” nadal czeka na podjęcie.\n\n" +
                $"Zgłaszający: {report.Author ?? "Klient"}\nData zgłoszenia: {report.CreatedAt:yyyy-MM-dd HH:mm} UTC\n" +
                $"Czas oczekiwania: {elapsed} {(elapsed == 1 ? "dzień" : "dni")}.";
            if (!await notifications.NotifyAsync(org, key, report.Title, body, token, id)) continue;

            var sentAt = clock.GetUtcNow().UtcDateTime;
            var delivery = new NotificationDelivery
            {
                OrganizationId = org, ResourceId = id, EventType = key,
                SentAt = sentAt, EffectiveDate = DateOnly.FromDateTime(sentAt)
            };
            db.NotificationDeliveries.Add(delivery);
            try
            {
                await db.SaveChangesAsync(token);
                if (tx is not null) await tx.CommitAsync(token);
            }
            finally { db.Entry(delivery).State = EntityState.Detached; }
        }
    }
}
