using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditJournalRetention(IServiceScopeFactory scopes, IOptions<AuditJournalOptions> config,
    ILogger<AuditJournalRetention> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var current = DateTime.UtcNow.Date;
                var activity = current.AddDays(-Math.Clamp(config.Value.ActivityDays, 1, 3650));
                var details = current.AddDays(-Math.Clamp(config.Value.LinkDetailDays, 1, 365));
                var statistics = current.AddDays(-Math.Clamp(config.Value.LinkStatisticsDays, 1, 3650));
                var journal = scope.ServiceProvider.GetRequiredService<AuditJournal>();
                await journal.RetainSinceAsync(activity, stoppingToken);
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await AggregateAndRetainAsync(db, details, DateOnly.FromDateTime(statistics), stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Audit log retention failed ({ErrorType}).", error.GetType().Name);
            }
        }
    }

    internal static async Task AggregateAndRetainAsync(AppDbContext db, DateTime cutoff, DateOnly aggregateCutoff, CancellationToken token)
    {
        if (!db.Database.IsNpgsql()) return;
        await using var transaction = await db.Database.BeginTransactionAsync(token);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(573131974735)", token);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "AuditShareDaily" ("LinkId", "Day", "Action", "Outcome", "Count")
            SELECT "LinkId", ("CreatedAt" AT TIME ZONE 'UTC')::date, "Action", "Outcome", count(*)
              FROM "AuditShareEvents"
             WHERE "CreatedAt" < {cutoff}
             GROUP BY "LinkId", ("CreatedAt" AT TIME ZONE 'UTC')::date, "Action", "Outcome"
            ON CONFLICT ("LinkId", "Day", "Action", "Outcome") DO UPDATE
                SET "Count" = "AuditShareDaily"."Count" + EXCLUDED."Count";
            """, token);
        await db.AuditShareEvents.Where(e => e.CreatedAt < cutoff).ExecuteDeleteAsync(token);
        await db.AuditShareDaily.Where(e => e.Day < aggregateCutoff).ExecuteDeleteAsync(token);
        await db.AuditShareBlocks.Where(b => !b.Permanent && b.WindowEndsAt < cutoff &&
            (b.BlockedUntil == null || b.BlockedUntil < cutoff)).ExecuteDeleteAsync(token);
        await transaction.CommitAsync(token);
    }
}
