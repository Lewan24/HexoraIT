using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.Administrator;

public static class IpEndpoints
{
    // One terminal event per HTTP request. Exclude client reports and domain events.
    private static readonly string[] Outcomes = ["request_completed", "security_probe_detected", "authentication_required",
        "access_denied", "route_not_found", "rate_limited", "server_error", "request_rejected", "redirect", "ip_blocked"];

    private static async Task<IQueryable<AuditEvent>> Requests(AppDbContext db, IConfiguration config, IpAccess access, bool includeTrusted, CancellationToken ct)
    {
        var settings = await AuditRetentionService.ReadAsync(db, config, ct);
        var days = settings.InventoryDays == 0 ? settings.LogDays : settings.InventoryDays;
        var cutoff = days > 0 ? DateTime.UtcNow.AddDays(-days) : DateTime.SpecifyKind(DateTime.MinValue, DateTimeKind.Utc);
        return AuditEndpoints.Visible(db, access, includeTrusted).Where(e => e.OccurredAt >= cutoff && e.ClientIp != null && e.Source == "server" && Outcomes.Contains(e.EventType));
    }

    public static void MapIpEndpoints(this RouteGroupBuilder audit)
    {
        audit.MapGet("/scan-patterns", async (AppDbContext db, CancellationToken ct) =>
        {
            var value = await db.AuditSettings.Select(s => s.ScanPatterns).SingleOrDefaultAsync(ct);
            return Results.Ok((value ?? "").Split('\n', StringSplitOptions.RemoveEmptyEntries));
        });
        audit.MapPut("/scan-patterns", async (string[] patterns, AppDbContext db, IConfiguration config,
            SecurityAuditLogger auditLog, CancellationToken ct) =>
        {
            if (patterns.Length > 50) return Results.BadRequest();
            var normalized = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var raw in patterns)
            {
                if (string.IsNullOrWhiteSpace(raw) || raw.Length > 512 || raw.Any(char.IsControl)) return Results.BadRequest();
                var part = raw.Trim();
                if (part.Contains("://"))
                {
                    if (!Uri.TryCreate(part, UriKind.Absolute, out var url) || url.Scheme is not ("http" or "https")
                        || url.UserInfo.Length != 0 || url.Query.Length != 0 || url.Fragment.Length != 0) return Results.BadRequest();
                    part = url.AbsolutePath;
                }
                part = IpAccess.DecodePath(part);
                if (part.Length is < 4 or > 200 || part.Count(char.IsLetterOrDigit) < 3 ||
                    part.Any(c => char.IsControl(c) || c is '?' or '#' or '*' or '%')) return Results.BadRequest();
                normalized.Add(part);
            }
            var settings = await db.AuditSettings.SingleOrDefaultAsync(s => s.Id == 1, ct);
            if (settings is null)
            {
                settings = await AuditRetentionService.ReadAsync(db, config, ct);
                db.AuditSettings.Add(settings);
            }
            settings.ScanPatterns = string.Join('\n', normalized);
            await db.SaveChangesAsync(ct);
            auditLog.Events.Add(new() { EventType = "scan_patterns_changed", Severity = "warning", Signal = $"count={normalized.Count}" });
            return Results.Ok(normalized.ToArray());
        }).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(65536));

        audit.MapGet("/ips", async (AppDbContext db, IConfiguration config, IpAccess access, HttpContext context,
            string? search, string? status, int? page, bool? includeTrusted, CancellationToken ct) =>
        {
            if (page is < 1 or > 100000 || search?.Length > 45 || status is not (null or "" or "blocked" or "trusted" or "scans"))
                return Results.BadRequest();

            var now = DateTime.UtcNow;
            var showTrusted = includeTrusted == true || status == "trusted";
            var configured = access.Trusted.Where(ip => !System.Net.IPAddress.IsLoopback(System.Net.IPAddress.Parse(ip))).ToArray();
            var rules = db.IpRules.AsNoTracking().Where(r => (r.Until == null || r.Until > now) &&
                r.Address != "::1" && !r.Address.StartsWith("127.") && (showTrusted || (!r.Trusted && !configured.Contains(r.Address))));
            var events = (await Requests(db, config, access, showTrusted, ct)).Select(e => new { Ip = e.ClientIp!, Seen = (DateTime?)e.OccurredAt, Probe = e.EventType == "security_probe_detected" })
                .Concat(rules.Select(r => new { Ip = r.Address, Seen = (DateTime?)null, Probe = false }));
            if (!string.IsNullOrWhiteSpace(search)) events = events.Where(e => e.Ip.Contains(search.Trim().ToLower()));
            if (status == "blocked") events = events.Where(e => !configured.Contains(e.Ip) && rules.Any(r => r.Address == e.Ip && !r.Trusted));
            if (status == "trusted") events = events.Where(e => configured.Contains(e.Ip) || rules.Any(r => r.Address == e.Ip && r.Trusted));
            var stats = events.GroupBy(e => e.Ip).Select(g => new
            {
                Ip = g.Key, Last = g.Max(e => e.Seen), Count = g.Count(e => e.Seen != null), Scans = g.Count(e => e.Probe)
            });
            if (status == "scans") stats = stats.Where(e => e.Scans > 0);
            var total = await stats.CountAsync(ct);
            var rows = await stats.OrderByDescending(e => e.Last.HasValue).ThenByDescending(e => e.Last).ThenBy(e => e.Ip)
                .Skip(((page ?? 1) - 1) * 25).Take(25).ToListAsync(ct);
            var ips = rows.Select(e => e.Ip).ToArray();
            var active = await rules.Where(r => ips.Contains(r.Address)).ToDictionaryAsync(r => r.Address, ct);
            var current = AuditCapture.Address(context.Connection.RemoteIpAddress);
            var items = rows.Select(row =>
            {
                var rule = active.GetValueOrDefault(row.Ip);
                var locked = configured.Contains(row.Ip) || access.IsProxy(row.Ip);
                return new { row.Ip, row.Last, row.Count, row.Scans, locked, self = row.Ip == current,
                    trusted = locked || rule?.Trusted == true, blocked = !locked && rule?.Trusted == false,
                    rule?.Automatic, rule?.Until, rule?.ChangedAt };
            });
            return Results.Ok(new { items, total, configured = showTrusted ? configured : Array.Empty<string>(), current });
        });

        audit.MapGet("/ips/status", async (AppDbContext db, IpAccess access, HttpContext context, string ip, CancellationToken ct) =>
        {
            if (IpAccess.Normalize(ip) is not string address) return Results.BadRequest();
            var now = DateTime.UtcNow;
            var rule = await db.IpRules.AsNoTracking().SingleOrDefaultAsync(r =>
                r.Address == address && (r.Until == null || r.Until > now), ct);
            var locked = access.Trusted.Contains(address) || access.IsProxy(address) ||
                System.Net.IPAddress.IsLoopback(System.Net.IPAddress.Parse(address));
            return Results.Ok(new { ip = address, locked, self = address == AuditCapture.Address(context.Connection.RemoteIpAddress),
                trusted = locked || rule?.Trusted == true, blocked = !locked && rule?.Trusted == false,
                rule?.Automatic, rule?.Until, rule?.ChangedAt });
        });

        audit.MapGet("/ips/requests", async (AppDbContext db, IConfiguration config, IpAccess access, string ip, int? page, bool? includeTrusted, CancellationToken ct) =>
        {
            if (IpAccess.Normalize(ip) is not string address || page is < 1 or > 100000) return Results.BadRequest();
            var query = (await Requests(db, config, access, includeTrusted == true, ct)).Where(e => e.ClientIp == address).GroupBy(e => new { e.Method, e.Path })
                .Select(g => new { g.Key.Method, g.Key.Path, Count = g.Count(), Blocked = g.Count(e => e.EventType == "ip_blocked" || e.Signal == "ip_auto_banned"), Last = g.Max(e => e.OccurredAt) });
            var items = await query.OrderByDescending(e => e.Count).ThenBy(e => e.Path).ThenBy(e => e.Method)
                .Skip(((page ?? 1) - 1) * 25).Take(26).ToListAsync(ct);
            return Results.Ok(new { items = items.Take(25), more = items.Count > 25 });
        });

        audit.MapPost("/ips", async (IpChange change, AppDbContext contextDb, IpAccess access, HttpContext context, SecurityAuditLogger auditLog, CancellationToken ct) =>
        {
            if (IpAccess.Normalize(change.Ip?.Trim()) is not string ip || change.Action is not ("ban" or "unban" or "trust" or "untrust")
                || change.Minutes is < 1 or > 525600 || (change.Action != "ban" && change.Minutes.HasValue))
                return Results.BadRequest("Invalid IP address or duration");
            if (access.Trusted.Contains(ip) || access.IsProxy(ip) ||
                (change.Action is "ban" or "trust" && System.Net.IPAddress.IsLoopback(System.Net.IPAddress.Parse(ip))) ||
                change.Action == "ban" && ip == AuditCapture.Address(context.Connection.RemoteIpAddress))
                return Results.Conflict("Protected IP address");

            var trusted = change.Action == "trust";
            var now = DateTime.UtcNow;
            var until = change.Minutes.HasValue ? now.AddMinutes(change.Minutes.Value) : (DateTime?)null;
            var changed = change.Action is "unban" or "untrust"
                ? await contextDb.IpRules.Where(r => r.Address == ip && r.Trusted == (change.Action == "untrust")).ExecuteDeleteAsync(ct)
                : await contextDb.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO "IpRules" ("Address","Trusted","Automatic","ChangedAt","Until")
                    VALUES ({ip}, {trusted}, FALSE, {now}, {until})
                    ON CONFLICT ("Address") DO UPDATE SET "Trusted" = excluded."Trusted", "Automatic" = FALSE,
                        "ChangedAt" = excluded."ChangedAt", "Until" = excluded."Until"
                    WHERE NOT "IpRules"."Trusted" OR excluded."Trusted"
                    """, ct);
            if (changed == 0) return Results.Conflict("Refresh IP rules");
            auditLog.Events.Add(new() { EventType = "ip_" + change.Action, Severity = "warning", Signal = $"{ip} {until:O}".Trim() });
            return Results.NoContent();
        });
    }

    public sealed record IpChange(string Ip, string Action, int? Minutes);
}
