using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed class PasswordTrashCleanup(IServiceScopeFactory scopes, ILogger<PasswordTrashCleanup> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await PurgeAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), DateTime.UtcNow, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { logger.LogError(ex, "Password trash cleanup failed"); }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public static Task<int> PurgeAsync(AppDbContext db, DateTime now, CancellationToken token)
    {
        var cutoff = now.AddDays(-PasswordVaultService.TrashRetentionDays);
        return db.Passwords.IgnoreQueryFilters().Where(item => item.DeletedAt <= cutoff).ExecuteDeleteAsync(token);
    }
}
