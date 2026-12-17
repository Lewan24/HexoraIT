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
        await Change("unban");
        await Change("ban", minutes: 5);
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/normal")).StatusCode);
        await db.IpRules.ExecuteUpdateAsync(s => s.SetProperty(r => r.Until, DateTime.UtcNow.AddSeconds(-1)));
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/normal")).StatusCode);
        await Change("ban");
        await Change("trust", "::ffff:" + target);
        await Change("ban", expected: HttpStatusCode.Conflict);
        Assert.Contains(target, await admin.GetStringAsync(url + "?status=trusted"));
        visitor.DefaultRequestHeaders.Add("X-Original-Path", "/.env");
        visitor.DefaultRequestHeaders.Add("X-Original-Method", "GET");
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.GetAsync("/_ip-check")).StatusCode);
        await Change("untrust");
        Assert.Equal(HttpStatusCode.Forbidden, (await visitor.GetAsync("/_ip-check")).StatusCode);
        await Change("unban");
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/normal")).StatusCode);
    }
}
