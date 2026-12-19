using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

internal sealed class MentionMailService(IServiceScopeFactory scopes, ILogger<MentionMailService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(10));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await DeliverAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(),
                    scope.ServiceProvider.GetRequiredService<IEmailSender>(), stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(ex, "Failed to process pending mentions");
            }
        }
    }

    internal static async Task DeliverAsync(AppDbContext db, IEmailSender sender, CancellationToken ct)
    {
        var pending = await db.MentionNotices.AsNoTracking().Where(n => n.MailPending)
            .OrderBy(n => n.CreatedAt).Take(50).ToListAsync(ct);
        foreach (var n in pending)
        {
            var target = await Discussions.Find(db, n.OrganizationId, n.Resource, n.RecordId, ct);
            var reader = target == null ? null : await Discussions.Readers(db, n.OrganizationId, n.Resource,
                n.RecordId, target).SingleOrDefaultAsync(r => r.Id == n.RecipientId, ct);
            // Claim before SMTP to avoid duplicate deliveries from concurrent application instances.
            if (await db.MentionNotices.Where(x => x.Id == n.Id && x.MailPending)
                    .ExecuteUpdateAsync(set => set.SetProperty(x => x.MailPending, false), ct) == 0 ||
                reader?.Email == null || target == null) continue;
            var org = await db.Organizations.Where(o => o.Id == n.OrganizationId).Select(o => o.Name).SingleAsync(ct);
            await sender.SendAsync(reader.Email, "HexoraIT · Nowa wzmianka",
                $"Oznaczono Cię w organizacji {org} w „{target.Name}”.\n\nOtwórz powiadomienia w HexoraIT, aby zobaczyć szczegóły i odpowiedzieć.", ct);
        }
    }
}
