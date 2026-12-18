using System.Net;
using System.Text.RegularExpressions;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application;

public sealed partial class IpAccess(IConfiguration config, IOptions<ForwardedHeadersOptions> forwarding)
{
    public string[] Trusted { get; } = (config["Security:TrustedIps"] ?? "")
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(ip => Normalize(ip) ?? throw new InvalidOperationException($"Invalid Security:TrustedIps entry: {ip}"))
        .Distinct().ToArray();

    public static string? Normalize(string? value)
    {
        if (value is null || value.Contains('%') || !IPAddress.TryParse(value, out var address)) return null;
        if (address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && address.ToString() != value) return null;
        return AuditCapture.Address(address);
    }

    public bool IsProxy(string ip)
    {
        var address = IPAddress.Parse(ip);
        return forwarding.Value.KnownProxies.Any(p => AuditCapture.Address(p) == ip)
            || forwarding.Value.KnownIPNetworks.Any(n => n.Contains(address));
    }

    // Only definitive path segments trigger a permanent ban. Broader hints stay in the audit.
    [GeneratedRegex(@"(?:^|/)(?:\.env(?:[._~-][a-z0-9._~-]*)?|\.git|\.svn|\.aws/credentials|\.ssh/id_rsa|wp-admin|wp-login\.php|wp-config\.php|xmlrpc\.php|phpmyadmin|phpinfo\.php|actuator/(?:env|heapdump)|passwd|etc/(?:shadow|passwd-)|server-status)(?:/|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Scan();

    public static string DecodePath(string path)
    {
        for (var i = 0; i < 2 && path.Contains('%'); i++) path = Uri.UnescapeDataString(path);
        return path.Replace('\\', '/');
    }

    public static bool IsScan(string path) => Scan().IsMatch(DecodePath(path));

    private static async Task Deny(HttpContext context)
    {
        context.Items["IpDenied"] = true;
        context.Response.StatusCode = 403;
        context.Response.Headers["X-Hexora-IP-Blocked"] = "1";
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers.CacheControl = "no-store";
        context.Response.ContentType = "text/plain; charset=utf-8";
        if (!HttpMethods.IsHead(context.Request.Method))
            await context.Response.WriteAsync("Adres IP jest zablokowany. Skontaktuj się z administratorem.");
    }

    public const string CheckPath = "/_ip-check";

    public async Task InvokeAsync(HttpContext context, RequestDelegate next)
    {
        var check = context.Request.Path == CheckPath;
        var ip = AuditCapture.Address(context.Connection.RemoteIpAddress);
        var path = check ? context.Request.Headers["X-Original-Path"].ToString() : context.Request.Path.Value ?? "";
        if (check && (context.Items["AuditPeerIp"] is not string peer || !IsProxy(peer) || !path.StartsWith('/')))
        {
            context.Response.StatusCode = 403;
            return;
        }

        var excluded = ip != null && (Trusted.Contains(ip) || IsProxy(ip));
        if (excluded) context.Items["SkipScanAlerts"] = true;
        if (ip != null && !excluded)
        {
            var db = context.RequestServices.GetRequiredService<AppDbContext>();
            var now = DateTime.UtcNow;
            var rule = await db.IpRules.AsNoTracking().SingleOrDefaultAsync(r =>
                r.Address == ip && (r.Until == null || r.Until > now), context.RequestAborted);
            if (rule is { Trusted: false })
            {
                await Deny(context);
                return;
            }
            if (rule?.Trusted == true || IPAddress.IsLoopback(IPAddress.Parse(ip)))
                context.Items["SkipScanAlerts"] = true;
            else if (
                (IsScan(path) || ((check || context.GetEndpoint() is null) &&
                    await MatchesPattern(db, path, context.RequestAborted))))
            {
                // A concurrent trust decision or active manual ban always wins.
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                var added = await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO "IpRules" ("Address","Trusted","Automatic","ChangedAt","Until")
                    VALUES ({ip}, FALSE, TRUE, {now}, NULL)
                    ON CONFLICT ("Address") DO UPDATE SET "Automatic" = TRUE, "ChangedAt" = {now}, "Until" = NULL
                    WHERE "IpRules"."Until" <= {now} AND NOT "IpRules"."Trusted"
                    """, timeout.Token);
                if (added > 0) context.Items["AutoBanned"] = true;
                if (added > 0 || await db.IpRules.AnyAsync(r => r.Address == ip && !r.Trusted &&
                    (r.Until == null || r.Until > now), context.RequestAborted))
                {
                    await Deny(context);
                    return;
                }
            }
        }
        if (check) context.Response.StatusCode = 204;
        else await next(context);
    }

    private static async Task<bool> MatchesPattern(AppDbContext db, string path, CancellationToken token)
    {
        var decoded = DecodePath(path);
        if (decoded is "/" or "/audyt" or "/share" or "/index.html" or "/env.js" or "/favicon.ico" ||
            decoded.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase) ||
            decoded.StartsWith("/audit-studio/", StringComparison.OrdinalIgnoreCase) ||
            decoded.StartsWith("/logo/", StringComparison.OrdinalIgnoreCase)) return false;
        var patterns = await db.AuditSettings.Where(s => s.Id == 1).Select(s => s.ScanPatterns).SingleOrDefaultAsync(token);
        return patterns?.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Any(fragment => decoded.Contains(fragment, StringComparison.OrdinalIgnoreCase)) == true;
    }
}
