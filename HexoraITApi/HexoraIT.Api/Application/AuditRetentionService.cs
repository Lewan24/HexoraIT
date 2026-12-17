using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed class AuditRetentionService(IServiceScopeFactory scopes, IConfiguration configuration,
    ILogger<AuditRetentionService> logger) : BackgroundService
{
    internal static async Task<AuditSettings> ReadAsync(AppDbContext db, IConfiguration config, CancellationToken ct) =>
        await db.AuditSettings.AsNoTracking().SingleOrDefaultAsync(x => x.Id == 1, ct)
            ?? new() { LogDays = Math.Max(0, config.GetValue<int>("Audit:RetentionDays")) };

    internal static async Task PurgeAsync(AppDbContext db, IConfiguration config, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var days = (await ReadAsync(db, config, ct)).LogDays;
            if (days <= 0) return;
            var cutoff = DateTime.UtcNow.AddDays(-days);
            var ids = await db.AuditEvents.Where(a => a.OccurredAt < cutoff)
                .OrderBy(a => a.OccurredAt).Select(a => a.Id).Take(10000).ToListAsync(ct);
            if (ids.Count == 0) return;
            await db.AuditEvents.Where(a => ids.Contains(a.Id)).ExecuteDeleteAsync(ct);
            if (ids.Count < 10000) return;
            await Task.Delay(250, ct);
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await PurgeAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), configuration, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { logger.LogError(ex, "Audit retention failed"); }
        }
    }
}
