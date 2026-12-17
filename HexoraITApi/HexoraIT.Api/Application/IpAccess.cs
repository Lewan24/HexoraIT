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
    [GeneratedRegex(@"(?:^|/)(?:\.env(?:[._~-][a-z0-9._~-]*)?|\.git|\.svn|\.aws/credentials|\.ssh/id_rsa|wp-admin|wp-login\.php|wp-config\.php|xmlrpc\.php|phpmyadmin|phpinfo\.php|actuator/(?:env|heapdump)|etc/passwd|server-status)(?:/|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Scan();

    public static bool IsScan(string path) =>
        Scan().IsMatch(Uri.UnescapeDataString(path).Replace('\\', '/'));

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

        if (ip != null && !Trusted.Contains(ip) && !IsProxy(ip))
        {
            var db = context.RequestServices.GetRequiredService<AppDbContext>();
            var now = DateTime.UtcNow;
            var scan = IsScan(path);
            if (scan)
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
            }
            if (context.Items.ContainsKey("AutoBanned") ||
                await db.IpRules.AnyAsync(r => r.Address == ip && !r.Trusted && (r.Until == null || r.Until > now), context.RequestAborted))
            {
                context.Response.StatusCode = 403;
                context.Items["IpDenied"] = true;
                return;
            }
        }
        if (check) context.Response.StatusCode = 204;
        else await next(context);
    }
}
