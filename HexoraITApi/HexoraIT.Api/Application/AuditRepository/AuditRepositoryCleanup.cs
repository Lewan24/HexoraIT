using HexoraITApi.Infrastructure;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditRepositoryCleanup(IServiceScopeFactory scopes, ILogger<AuditRepositoryCleanup> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                using var scope = scopes.CreateScope();
                var store = scope.ServiceProvider.GetRequiredService<AuditObjectStore>();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var cache = scope.ServiceProvider.GetRequiredService<AuditSessionCache>();
                var now = DateTime.UtcNow;
                var expired = await db.AuditUnlockSessions.Where(s => s.ExpiresAt < now)
                    .OrderBy(s => s.ExpiresAt).Select(s => s.Id).Take(1000).ToArrayAsync(stoppingToken);
                if (expired.Length > 0)
                {
                    await db.AuditUnlockSessions.Where(s => expired.Contains(s.Id) && s.ExpiresAt < now).ExecuteDeleteAsync(stoppingToken);
                    var stillActive = await db.AuditUnlockSessions.Where(s => expired.Contains(s.Id)).Select(s => s.Id).ToArrayAsync(stoppingToken);
                    foreach (var id in expired.Except(stillActive)) await cache.DeleteAsync(id);
                }
                await db.AuditRevokedLogins.Where(s => s.ExpiresAt < now).ExecuteDeleteAsync(stoppingToken);
                var expiredPublic = await db.AuditShareSessions.AsNoTracking().Where(s => s.ExpiresAt < now)
                    .OrderBy(s => s.ExpiresAt).Take(1000).ToArrayAsync(stoppingToken);
                foreach (var session in expiredPublic)
                {
                    if (await db.AuditShareSessions.Where(s => s.Id == session.Id).ExecuteDeleteAsync(stoppingToken) != 1) continue;
                    db.AuditShareEvents.Add(new AuditShareEvent
                    {
                        LinkId = session.LinkId, SessionId = session.Id, Address = session.Address, CreatedAt = now,
                        Action = "session_expired", Outcome = "success",
                    });
                    await cache.DeleteAsync(session.Id);
                }
                if (expiredPublic.Length > 0) await db.SaveChangesAsync(stoppingToken);
                await db.AuditShareRates.Where(r => r.ExpiresAt < now).ExecuteDeleteAsync(stoppingToken);
                foreach (var candidate in store.OldCandidates(now.AddDays(-2)))
                {
                    stoppingToken.ThrowIfCancellationRequested();
                    if (candidate.Temporary || !await db.AuditMaterialVersions.AnyAsync(v => v.Id == candidate.Version, stoppingToken))
                        File.Delete(candidate.Path);
                }
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Audit repository cleanup did not complete ({Type}).", error.GetType().Name);
            }
        }
    }
}
