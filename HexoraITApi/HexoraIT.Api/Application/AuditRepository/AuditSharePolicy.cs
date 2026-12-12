using System.Net;
using System.Security.Cryptography;
using System.Text;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditShareOptions
{
    public bool Enabled { get; set; }
    public int SessionMinutes { get; set; } = 15;
    public int DefaultLifetimeDays { get; set; } = 7;
    public int MaximumLifetimeDays { get; set; } = 90;
    public int FailureLimit { get; set; } = 3;
    public int FailureWindowMinutes { get; set; } = 15;
    public int BlockMinutes { get; set; } = 30;
    public bool PermanentAutomaticBlock { get; set; }
    public int RequestsPerIpPerMinute { get; set; } = 30;
    public int RequestsPerLinkPerMinute { get; set; } = 100;
    public int GlobalRequestsPerMinute { get; set; } = 500;
    public int ConcurrentAuthentications { get; set; } = 4;
    public string[] RedirectHosts { get; set; } = [];
    public string[] RedirectPaths { get; set; } = [];
}

internal sealed class AuditSharePolicy(IOptions<AuditShareOptions> config)
{
    internal AuditShareOptions Options { get; } = config.Value;
    private readonly SemaphoreSlim crypto = new(Math.Clamp(config.Value.ConcurrentAuthentications, 1, 16));

    public bool TryBeginAuthentication() => crypto.Wait(0);
    public void EndAuthentication() => crypto.Release();

    public static bool TryNormalizeIps(string[]? values, out string[] ranges)
    {
        ranges = [];
        if (values is null) return true;
        if (values.Length > 100) return false;
        var canonical = new HashSet<string>(StringComparer.Ordinal);
        foreach (var value in values)
        {
            if (value is null || value.Length is 0 or > 100) return false;
            if (IpSubnetRange.TryParse(value, out var range))
                canonical.Add(new IPAddress(range.Network) + "/" + range.PrefixLength);
            else if (IpSubnetRange.TryAddress(value, out var ip)) canonical.Add(ip.ToString());
            else return false;
        }
        ranges = canonical.Order(StringComparer.Ordinal).ToArray();
        return true;
    }

    public static string Address(HttpContext context) => context.Connection.RemoteIpAddress is { } ip
        ? IpSubnetRange.Normalize(ip).ToString() : "";

    public static bool Allows(AuditShareLink link, string address) =>
        link.AllowedIps.Length == 0 || IpSubnetRange.TryAddress(address, out var ip) && link.AllowedIps.Any(entry =>
            IpSubnetRange.TryParse(entry, out var range) ? range.Contains(ip) :
            IpSubnetRange.TryAddress(entry, out var exact) && exact.Equals(ip));

    public string? Redirect(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (value.Length > 300 || value.Any(c => char.IsControl(c) || c is '\\' or '#' or '?' or '%')) return null;
        if (value.StartsWith('/') && !value.StartsWith("//", StringComparison.Ordinal))
            return Options.RedirectPaths.Contains(value, StringComparer.Ordinal) &&
                !value.StartsWith("/share", StringComparison.OrdinalIgnoreCase) &&
                !value.StartsWith("/api", StringComparison.OrdinalIgnoreCase) ? value : null;
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps ||
            uri.UserInfo.Length != 0 || !uri.IsDefaultPort || !Options.RedirectHosts.Contains(uri.IdnHost, StringComparer.OrdinalIgnoreCase))
            return null;
        if (uri.AbsolutePath.StartsWith("/share", StringComparison.OrdinalIgnoreCase) ||
            uri.AbsolutePath.StartsWith("/api", StringComparison.OrdinalIgnoreCase)) return null;
        return uri.AbsoluteUri;
    }

    public async Task<bool> PermitClientAsync(AppDbContext db, string address, CancellationToken token)
    {
        var minute = CurrentMinute();
        return await ReserveAsync(db, $"global/{minute.Ticks}", minute, Options.GlobalRequestsPerMinute, token) &&
            await ReserveAsync(db, $"ip/{address}/{minute.Ticks}", minute, Options.RequestsPerIpPerMinute, token);
    }

    public Task<bool> PermitLinkAsync(AppDbContext db, string code, CancellationToken token)
    {
        var minute = CurrentMinute();
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code)));
        return ReserveAsync(db, $"link/{hash}/{minute.Ticks}", minute, Options.RequestsPerLinkPerMinute, token);
    }

    private static DateTime CurrentMinute()
    {
        var ticks = DateTime.UtcNow.Ticks;
        return new(ticks - ticks % TimeSpan.TicksPerMinute, DateTimeKind.Utc);
    }

    private static async Task<bool> ReserveAsync(AppDbContext db, string key, DateTime minute, int limit, CancellationToken token) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "AuditShareRates" ("Key", "ExpiresAt", "Count") VALUES ({key}, {minute.AddMinutes(1)}, 1)
            ON CONFLICT ("Key") DO UPDATE SET "Count" = "AuditShareRates"."Count" + 1
            WHERE "AuditShareRates"."Count" < {Math.Clamp(limit, 1, 100000)}
            """, token) == 1;

    public static Task<bool> BlockedAsync(AppDbContext db, Guid link, string ip, DateTime now, CancellationToken token) =>
        db.AuditShareBlocks.AnyAsync(b => b.LinkId == link && b.Address == ip &&
            (b.Permanent || b.BlockedUntil > now), token);

    public async Task FailedAsync(AppDbContext db, Guid link, string ip, DateTime now, CancellationToken token)
    {
        var end = now.AddMinutes(Math.Clamp(Options.FailureWindowMinutes, 1, 1440));
        var until = now.AddMinutes(Math.Clamp(Options.BlockMinutes, 1, 10080));
        var limit = Math.Clamp(Options.FailureLimit, 2, 50);
        const string reason = "failed_passwords";
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "AuditShareBlocks" ("LinkId","Address","Failures","WindowEndsAt","BlockedAt","BlockedUntil","Permanent","Reason")
            VALUES ({link}, {ip}, 1, {end}, NULL, NULL, FALSE, {reason})
            ON CONFLICT ("LinkId","Address") DO UPDATE SET
                "Failures" = CASE WHEN "AuditShareBlocks"."WindowEndsAt" <= {now} THEN 1 ELSE "AuditShareBlocks"."Failures" + 1 END,
                "WindowEndsAt" = CASE WHEN "AuditShareBlocks"."WindowEndsAt" <= {now} THEN {end} ELSE "AuditShareBlocks"."WindowEndsAt" END,
                "BlockedAt" = CASE WHEN "AuditShareBlocks"."WindowEndsAt" > {now}
                    AND "AuditShareBlocks"."Failures" + 1 >= {limit} THEN {now} ELSE NULL END,
                "BlockedUntil" = CASE WHEN "AuditShareBlocks"."WindowEndsAt" > {now}
                    AND "AuditShareBlocks"."Failures" + 1 >= {limit} THEN {until} ELSE NULL END,
                "Permanent" = "AuditShareBlocks"."WindowEndsAt" > {now}
                    AND "AuditShareBlocks"."Failures" + 1 >= {limit} AND {Options.PermanentAutomaticBlock},
                "Reason" = {reason}
            WHERE NOT "AuditShareBlocks"."Permanent"
                AND ("AuditShareBlocks"."BlockedUntil" IS NULL OR "AuditShareBlocks"."BlockedUntil" <= {now})
            """, token);
    }
}
