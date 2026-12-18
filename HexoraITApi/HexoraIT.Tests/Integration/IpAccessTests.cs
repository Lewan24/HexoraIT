using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace HexoraIT.Tests.Integration;

public class IpAccessTests
{
    [Theory]
    [InlineData("/api/.ENV.local", true)]
    [InlineData("/.git/config", true)]
    [InlineData("/%2Eenv", true)]
    [InlineData("/api%2F.env", true)]
    [InlineData("/assets/.environment", false)]
    [InlineData("/.github", false)]
    [InlineData("/env.js", false)]
    [InlineData("/passwd", true)]
    [InlineData("/etc/%2570asswd", true)]
    [InlineData("/passwd-manager", false)]
    public void ScanSegments(string path, bool expected) => Assert.Equal(expected, IpAccess.IsScan(path));

    private sealed class Peer : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((ctx, run) =>
            {
                ctx.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.1");
                return run(ctx);
            });
            next(app);
        };
    }

    [Fact]
    public async Task AdminControlsAndAutomaticBansShareRulesAndCountOnlyRealRequests()
    {
        using var root = new SecurityWebApplicationFactory();
        using var factory = root.WithWebHostBuilder(b =>
        {
            b.ConfigureServices(s => s.AddSingleton<IStartupFilter, Peer>());
            b.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ReverseProxy:KnownProxies:0"] = "192.0.2.1", ["Security:TrustedIps"] = "::ffff:192.0.2.9"
            }));
        });
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var user = new User { Email = "admin@test.local", DisplayName = "Admin", SystemRole = SystemRole.Admin, PasswordHash = [1], PasswordSalt = [1] };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        HttpClient Client(string ip)
        {
            var c = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
            c.DefaultRequestHeaders.Add("X-Forwarded-For", ip);
            return c;
        }
        const string url = "/api/admin/audit/ips";
        const string target = "192.0.2.3";
        using var admin = Client("192.0.2.2");
        using var visitor = Client(target);
        using var trusted = Client("192.0.2.9");
        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.GetAsync(url + "/status?ip=" + target)).StatusCode);
        admin.DefaultRequestHeaders.Authorization = new("Bearer", scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
            .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp));
        async Task Change(string action, string ip = target, int? minutes = null, HttpStatusCode expected = HttpStatusCode.NoContent)
            => Assert.Equal(expected, (await admin.PostAsJsonAsync(url, new { action, ip, minutes })).StatusCode);
        await Change("ban", "192.0.2.2", expected: HttpStatusCode.Conflict);
        await Change("ban", "192.0.2.9", expected: HttpStatusCode.Conflict);
        await Change("ban", "invalid", expected: HttpStatusCode.BadRequest);
        await Change("ban", minutes: 0, expected: HttpStatusCode.BadRequest);
        Assert.Equal(HttpStatusCode.NotFound, (await trusted.GetAsync("/api/.env")).StatusCode);
        await visitor.PostAsJsonAsync("/api/audit/client", new { eventType = "security_probe", path = "/.env" });
        Assert.False(await db.IpRules.AnyAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/api/.env?secret=hidden")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/api/normal")).StatusCode);
        var row = (await admin.GetFromJsonAsync<JsonElement>(url + "?status=blocked")).GetProperty("items")[0];
        Assert.Equal(3, row.GetProperty("count").GetInt32());
        Assert.Equal(1, row.GetProperty("scans").GetInt32());
        Assert.True(row.GetProperty("automatic").GetBoolean());
        Assert.Equal(JsonValueKind.Null, row.GetProperty("until").ValueKind);
        Assert.Contains(target, await admin.GetStringAsync(url + "?status=scans&search=192.0.2.3"));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync(url + "?page=0")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync(url + "/requests?ip=bad")).StatusCode);
        var details = await admin.GetStringAsync(url + "/requests?ip=" + target);
        Assert.Contains("/api/.env", details);
        Assert.DoesNotContain("hidden", details);
        async Task<JsonElement> Status(string ip) => await admin.GetFromJsonAsync<JsonElement>(url + "/status?ip=" + ip);
        const string hidden = "/api/admin/audit?hideBlocked=true&ip=" + target;
        Assert.True((await Status(target)).GetProperty("blocked").GetBoolean());
        Assert.True((await Status("192.0.2.2")).GetProperty("self").GetBoolean());
        Assert.True((await Status("192.0.2.9")).GetProperty("trusted").GetBoolean());
        Assert.True((await Status("192.0.2.1")).GetProperty("locked").GetBoolean());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync(url + "/status?ip=invalid")).StatusCode);
        Assert.Equal(0, (await admin.GetFromJsonAsync<JsonElement>(hidden)).GetProperty("total").GetInt32());
        Assert.Equal(0, (await admin.GetFromJsonAsync<JsonElement>("/api/admin/audit/summary?hideBlocked=true")).GetProperty("blocked").GetInt32());
        await Change("unban");
        Assert.False((await Status(target)).GetProperty("blocked").GetBoolean());
        Assert.Contains(target, await admin.GetStringAsync(hidden));
        await Change("ban", minutes: 5);
        Assert.True((await Status(target)).GetProperty("blocked").GetBoolean());
        Assert.DoesNotContain(target, await admin.GetStringAsync(hidden + "&includeTrusted=true"));
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/normal")).StatusCode);
        await db.IpRules.ExecuteUpdateAsync(s => s.SetProperty(r => r.Until, DateTime.UtcNow.AddSeconds(-1)));
        Assert.False((await Status(target)).GetProperty("blocked").GetBoolean());
        Assert.Contains(target, await admin.GetStringAsync(hidden));
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/normal")).StatusCode);
        await Change("ban");
        await Change("trust", "::ffff:" + target);
        Assert.True((await Status(target)).GetProperty("trusted").GetBoolean());
        Assert.DoesNotContain(target, await admin.GetStringAsync(hidden));
        Assert.Contains(target, await admin.GetStringAsync(hidden + "&includeTrusted=true"));
        await Change("ban", expected: HttpStatusCode.Conflict);
        Assert.Contains(target, await admin.GetStringAsync(url + "?status=trusted"));
        visitor.DefaultRequestHeaders.Add("X-Original-Path", "/.env");
        visitor.DefaultRequestHeaders.Add("X-Original-Method", "GET");
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.GetAsync("/_ip-check")).StatusCode);
        await Change("untrust");
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/_ip-check")).StatusCode);
        await Change("unban");
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/normal")).StatusCode);
        const string patterns = "/api/admin/audit/scan-patterns";
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PutAsJsonAsync(patterns, new[] { "other" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync(patterns, new[] { "/" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync(patterns, new[] { "https://example.test/hidden-backup", "private-folder" })).StatusCode);
        Assert.Contains("/hidden-backup", await admin.GetStringAsync(patterns));
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/normal?q=hidden-backup")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/api/HIDDEN-backup")).StatusCode);
        visitor.DefaultRequestHeaders.Authorization = admin.DefaultRequestHeaders.Authorization;
        var denied = await visitor.PutAsJsonAsync(patterns, Array.Empty<string>());
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        Assert.Equal("1", Assert.Single(denied.Headers.GetValues("X-Hexora-IP-Blocked")));
        Assert.Contains("zablokowany", await denied.Content.ReadAsStringAsync());
        Assert.Contains("/hidden-backup", await admin.GetStringAsync(patterns));
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/etc/passwd")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/_ip-check")).StatusCode);
        Assert.True(await db.AuditEvents.AnyAsync(e => e.ClientIp == target && e.Path == "/etc/passwd" && e.EventType == "ip_blocked" && e.StatusCode == 403));
        await Change("trust", target);
        await Change("trust", "127.0.0.1", expected: HttpStatusCode.Conflict);
        using var local = Client("127.0.0.1");
        Assert.Equal(HttpStatusCode.NotFound, (await local.GetAsync("/etc/passwd")).StatusCode);
        const string logs = "/api/admin/audit";
        Assert.DoesNotContain(target, await admin.GetStringAsync(url));
        Assert.DoesNotContain("192.0.2.9", await admin.GetStringAsync(url));
        Assert.Contains(target, await admin.GetStringAsync(url + "?includeTrusted=true"));
        Assert.DoesNotContain("127.0.0.1", await admin.GetStringAsync(url + "?includeTrusted=true"));
        Assert.DoesNotContain(target, await admin.GetStringAsync(logs + "?category=blocked"));
        Assert.Contains(target, await admin.GetStringAsync(logs + "?category=blocked&includeTrusted=true"));
        Assert.DoesNotContain("127.0.0.1", await admin.GetStringAsync(logs + "?category=incidents&includeTrusted=true"));
        var summary = await admin.GetFromJsonAsync<JsonElement>(logs + "/summary?includeTrusted=true");
        foreach (var category in new[] { "warnings", "failures", "errors", "denied", "rateLimited", "incidents", "notFound", "blocked" })
        {
            var list = await admin.GetFromJsonAsync<JsonElement>(logs + "?category=" + category + "&includeTrusted=true");
            Assert.Equal(summary.GetProperty(category).GetInt32(), list.GetProperty("total").GetInt32());
        }
    }
}
