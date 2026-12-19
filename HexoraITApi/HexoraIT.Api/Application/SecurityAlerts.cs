using System.Threading.Channels;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

// Do not let SMTP latency block sign-in or let a scan generate unbounded email.
public sealed class SecurityAlerts(IServiceScopeFactory scopes, ILogger<SecurityAlerts> logger) : BackgroundService
{
    internal sealed record Alert(string Key, string Ip, string? Account, DateTime Time, string Subject, string Message);
    private readonly Channel<Alert> pending = Channel.CreateBounded<Alert>(256);
    private readonly Dictionary<(string Key, string Ip, string? Account), DateTime> recent = [];

    internal static Alert? Select(AuditEvent item)
    {
        if (item.Source != "server") return null;
        var ip = item.ClientIp ?? "—";
        return item.EventType switch
        {
            "authentication_failed" => new(item.EventType, ip, item.Account, item.OccurredAt,
                "Nieudane logowanie", "Odrzucono próbę logowania do aplikacji."),
            "archive_reauthentication_failed" => new(item.EventType, ip, item.UserId?.ToString(), item.OccurredAt,
                "Odrzucona autoryzacja archiwum", "Nie udało się potwierdzić hasła do operacji na archiwum organizacji."),
            "ip_ban" when item.Signal is { } target => new("ip_banned", target.Split(' ')[0], null, item.OccurredAt,
                "Ręczna blokada IP", $"Administrator z adresu {ip} zablokował adres {target}."),
            "security_probe_detected" when item.Signal == "ip_auto_banned" => new("ip_banned", ip, null, item.OccurredAt,
                "Automatyczna blokada IP", $"Wykryto skanowanie i zablokowano adres bezterminowo. Ścieżka: {item.Path}"),
            "security_probe_detected" => new(item.EventType, ip, null, item.OccurredAt,
                "Podejrzane żądanie", $"Serwer wykrył podejrzaną ścieżkę: {item.Path}"),
            _ => null
        };
    }

    internal void Enqueue(IEnumerable<AuditEvent> events)
    {
        foreach (var item in events)
        {
            var alert = Select(item);
            if (alert is null) continue;
            var key = (alert.Key, alert.Ip, alert.Account);
            lock (recent)
            {
                var now = DateTime.UtcNow;
                foreach (var expired in recent.Where(x => x.Value <= now).Select(x => x.Key).ToList())
                    recent.Remove(expired);
                if (recent.ContainsKey(key) || recent.Keys.Count(x => x.Key == alert.Key) >= 20) continue;
                if (pending.Writer.TryWrite(alert)) recent[key] = now.AddMinutes(5);
            }
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var alert in pending.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                timeout.CancelAfter(TimeSpan.FromMinutes(2));
                await DeliverAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(),
                    scope.ServiceProvider.GetRequiredService<IEmailSender>(), alert, timeout.Token);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
            catch (Exception ex) { logger.LogError(ex, "Security email failed for {Key}", alert.Key); }
        }
    }

    internal static async Task DeliverAsync(AppDbContext db, IEmailSender sender, Alert alert, CancellationToken ct)
    {
        if (!await db.GlobalEmailSettings.AnyAsync(x => x.Id == 1 && x.Enabled, ct)) return;
        var policy = await NotificationRules.ReadAsync(db, ct);
        var rule = NotificationRules.Global(policy, true).GetValueOrDefault(alert.Key);
        var selected = NotificationRules.Selected(rule);
        if (rule != "admins" && selected.Length == 0) return;
        var mail = NotificationRules.Render(policy, alert.Key, alert.Subject, alert.Message,
            ip: alert.Ip, account: alert.Account, time: alert.Time);
        var admins = await db.Users.Where(u => u.SystemRole == SystemRole.Admin && u.IsActive && !u.IsBlocked && u.EmailConfirmed)
            .Where(u => rule == "admins" || selected.Contains(u.Id))
            .Select(u => u.Email).Distinct().ToListAsync(ct);
        foreach (var admin in admins) await sender.SendAsync(admin, mail.Subject, mail.Body, ct, new(EmailKind.Security));
    }
}
