using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using ICSharpCode.SharpZipLib.Zip;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;

namespace HexoraIT.Tests.Integration;

public sealed class PublicAuditPostgresFactAttribute : FactAttribute
{
    public PublicAuditPostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_POSTGRES")) ||
            string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_REDIS")))
            Skip = "Set disposable PostgreSQL and Redis connections for public audit sharing tests.";
    }
}

public sealed class PublicAuditSharingTests
{
    [PublicAuditPostgresFact]
    public async Task DelegationIpPolicyConcurrentFailuresAndRevocationWorkAcrossRequests()
    {
        var admin = Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_POSTGRES")!;
        var databaseName = "hexora_public_audit_" + Guid.NewGuid().ToString("N");
        var root = Path.Combine(Path.GetTempPath(), databaseName);
        await using var connection = new NpgsqlConnection(admin);
        await connection.OpenAsync();
        await using (var command = new NpgsqlCommand($"CREATE DATABASE \"{databaseName}\"", connection)) await command.ExecuteNonQueryAsync();

        try
        {
            var database = new NpgsqlConnectionStringBuilder(admin) { Database = databaseName, Pooling = false }.ConnectionString;
            using var original = new SecurityWebApplicationFactory();
            var sessionKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
            void ConfigureReplica(IWebHostBuilder builder)
            {
                builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["AuditRepository:RootPath"] = root,
                    ["AuditRepository:Redis"] = Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_REDIS"),
                    ["AuditRepository:SessionKey"] = sessionKey,
                    ["AuditRepository:UnlockAttemptsPerWindow"] = "20",
                    ["AuditSharing:Enabled"] = "true",
                    ["AuditSharing:RequestsPerIpPerMinute"] = "100",
                    ["AuditSharing:RedirectHosts:0"] = "example.invalid",
                    ["ReverseProxy:KnownProxies:0"] = "192.0.2.90",
                }));
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<DbContextOptions<AppDbContext>>();
                    services.RemoveAll<DbContextOptions>();
                    services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();
                    services.RemoveAll<AppDbContext>();
                    services.AddDbContext<AppDbContext>(options => options.UseNpgsql(database));
                    services.AddTransient<IStartupFilter, PeerFixture>();
                });
            }
            using var factory = original.WithWebHostBuilder(ConfigureReplica);
            using var replica = original.WithWebHostBuilder(ConfigureReplica);
            using var owner = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
            using var recipient = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
            using var secondRecipient = replica.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
            const string accountPassword = "test account password for sharing 90";
            const string auditPassword = "test audit password for sharing 33";
            const string linkPassword = "separately generated link passphrase 44";
            var organization = new Organization { Name = "Delegation test" };
            var user = new User { Email = "public-shares@fixture.invalid", DisplayName = "Owner" };
            var audit = new OrganizationAudit { OrganizationId = organization.Id, Title = "Internal name", CreatedById = user.Id, AuditDate = new DateOnly(2026, 12, 12) };
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.Database.MigrateAsync();
                (user.PasswordHash, user.PasswordSalt) = scope.ServiceProvider.GetRequiredService<IPasswordHasher>().Hash(accountPassword);
                db.AddRange(organization, user, audit, new UserOrganization { OrganizationId = organization.Id, UserId = user.Id, Role = OrgRole.Owner });
                await db.SaveChangesAsync();
                owner.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
                    scope.ServiceProvider.GetRequiredService<IJwtTokenService>().CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp));
            }

            var rootPath = $"/api/organizations/{organization.Id}/audit-history/{audit.Id}/repository";
            var publicPath = "/api/audit-share";
            var initialized = await owner.PostAsJsonAsync(rootPath + "/initialize", new { password = auditPassword, confirmation = auditPassword, understandsLoss = true });
            initialized.StatusCode.Should().Be(HttpStatusCode.NoContent);
            var (unlock, body) = await Post(owner, rootPath + "/unlock", new { password = auditPassword });
            unlock.Should().Be(HttpStatusCode.OK);
            owner.DefaultRequestHeaders.Add("X-Audit-Session", body.GetProperty("token").GetString());
            var selected = await Upload("delegated.txt");
            var excluded = await Upload("private.txt");
            var (invalidSettings, validation) = await Post(owner, rootPath + "/shares", new
            {
                name = "Internal link", publicTitle = "Public title", password = linkPassword, auditPassword, accountPassword,
                materialIds = new[] { selected }, expiresAt = DateTime.UtcNow.AddMinutes(-1), downloadLimit = 0,
                allowedIps = new[] { "invalid-address" }, denialRedirect = "https://not-approved.invalid/denied",
            });
            invalidSettings.Should().Be(HttpStatusCode.BadRequest);
            validation.GetProperty("errors").EnumerateObject().Select(error => error.Name)
                .Should().BeEquivalentTo("expiresAt", "permissions", "downloadLimit", "allowedIps", "denialRedirect");
            var (created, link) = await Post(owner, rootPath + "/shares", new
            {
                name = "Internal link", publicTitle = "Public title", password = linkPassword, auditPassword, accountPassword,
                materialIds = new[] { selected }, preview = true, download = true, archive = true, downloadLimit = 1,
                allowedIps = new[] { "198.51.100.0/24", "2001:db8::/32" }, denialRedirect = "https://example.invalid/denied",
            });
            created.Should().Be(HttpStatusCode.OK);
            var code = link.GetProperty("code").GetString()!;
            var linkId = link.GetProperty("id").GetGuid();
            var (secondCreated, secondLink) = await Post(owner, rootPath + "/shares", new
            {
                name = "Independent address", publicTitle = "Independent archive", password = linkPassword, auditPassword, accountPassword,
                materialIds = new[] { selected }, archive = true,
            });
            secondCreated.Should().Be(HttpStatusCode.OK);

            recipient.DefaultRequestHeaders.Add("X-Test-Peer", "203.0.113.7");
            recipient.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.27");
            var (denied, redirect) = await Post(recipient, publicPath + "/info", new { code });
            denied.Should().Be(HttpStatusCode.Forbidden);
            redirect.GetProperty("redirect").GetBoolean().Should().BeTrue();
            using var redirectForm = new FormUrlEncodedContent([new("code", code)]);
            using var destination = await recipient.PostAsync(publicPath + "/denied", redirectForm);
            destination.StatusCode.Should().Be(HttpStatusCode.SeeOther);
            destination.Headers.Location!.AbsoluteUri.Should().Be("https://example.invalid/denied");

            recipient.DefaultRequestHeaders.Remove("X-Test-Peer");
            recipient.DefaultRequestHeaders.Add("X-Test-Peer", "192.0.2.90");
            var (opened, metadata) = await Post(recipient, publicPath + "/info", new { code });
            opened.Should().Be(HttpStatusCode.OK);
            metadata.GetProperty("publicTitle").GetString().Should().Be("Public title");
            secondRecipient.DefaultRequestHeaders.Add("X-Test-Peer", "192.0.2.90");
            secondRecipient.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.27");
            var wrong = await Task.WhenAll(Enumerable.Range(0, 3).Select(attempt =>
                Post(attempt == 1 ? secondRecipient : recipient, publicPath + "/authenticate", new { code, password = "wrong link credential for tests" })));
            wrong.Should().AllSatisfy(attempt => attempt.Status.Should().Be(HttpStatusCode.Forbidden));
            (await Post(recipient, publicPath + "/authenticate", new { code, password = linkPassword })).Status.Should().Be(HttpStatusCode.Forbidden);
            var independentCode = secondLink.GetProperty("code").GetString()!;
            var (independentAccess, independentSession) = await Post(recipient, publicPath + "/authenticate",
                new { code = independentCode, password = linkPassword });
            independentAccess.Should().Be(HttpStatusCode.OK);
            recipient.DefaultRequestHeaders.Add("X-Public-Audit-Session", independentSession.GetProperty("token").GetString());
            using (var sharedZip = await recipient.PostAsJsonAsync(publicPath + "/zip", new { password = linkPassword }))
            {
                sharedZip.StatusCode.Should().Be(HttpStatusCode.OK);
                using var archive = new ZipFile(new MemoryStream(await sharedZip.Content.ReadAsByteArrayAsync())) { Password = linkPassword };
                archive.GetEntry("delegated.txt").AESKeySize.Should().Be(256);
                archive.GetEntry("private.txt").Should().BeNull();
            }
            recipient.DefaultRequestHeaders.Remove("X-Public-Audit-Session");
            var unblock = await owner.PostAsJsonAsync(rootPath + $"/shares/{linkId}/blocks", new { address = "198.51.100.27", unblock = true });
            unblock.StatusCode.Should().Be(HttpStatusCode.NoContent);
            var (accepted, session) = await Post(recipient, publicPath + "/authenticate", new { code, password = linkPassword });
            accepted.Should().Be(HttpStatusCode.OK);
            recipient.DefaultRequestHeaders.Add("X-Public-Audit-Session", session.GetProperty("token").GetString());
            secondRecipient.DefaultRequestHeaders.Add("X-Public-Audit-Session", session.GetProperty("token").GetString());
            var (listed, list) = await Post(secondRecipient, publicPath + "/materials", new { });
            listed.Should().Be(HttpStatusCode.OK);
            var entry = list.GetProperty("items").EnumerateArray().Should().ContainSingle().Which;
            entry.GetProperty("name").GetString().Should().Be("delegated.txt");
            var entryId = entry.GetProperty("id").GetGuid();
            (await recipient.GetAsync(publicPath + $"/materials/{excluded}/download")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            var preview = await recipient.GetAsync(publicPath + $"/materials/{entryId}/preview");
            preview.StatusCode.Should().Be(HttpStatusCode.OK);
            preview.Headers.CacheControl!.NoStore.Should().BeTrue();
            var downloads = await Task.WhenAll(recipient.GetAsync(publicPath + $"/materials/{entryId}/download"),
                secondRecipient.GetAsync(publicPath + $"/materials/{entryId}/download"));
            downloads.Select(response => response.StatusCode).Should().BeEquivalentTo([HttpStatusCode.OK, HttpStatusCode.Forbidden]);

            const string replacement = "replacement personal link secret 51";
            var changed = await owner.PostAsJsonAsync(rootPath + $"/shares/{linkId}/action",
                new { action = "change-password", previousPassword = linkPassword, newPassword = replacement, accountPassword });
            changed.StatusCode.Should().Be(HttpStatusCode.OK);
            (await Post(recipient, publicPath + "/materials", new { })).Status.Should().Be(HttpStatusCode.Forbidden);
            (await Post(secondRecipient, publicPath + "/materials", new { })).Status.Should().Be(HttpStatusCode.Forbidden);
            recipient.DefaultRequestHeaders.Remove("X-Public-Audit-Session");
            (await Post(recipient, publicPath + "/authenticate", new { code, password = linkPassword })).Status.Should().Be(HttpStatusCode.Forbidden);
            var (reopened, changedSession) = await Post(recipient, publicPath + "/authenticate", new { code, password = replacement });
            reopened.Should().Be(HttpStatusCode.OK);
            recipient.DefaultRequestHeaders.Add("X-Public-Audit-Session", changedSession.GetProperty("token").GetString());

            (await owner.DeleteAsync(rootPath + $"/shares/{linkId}/scope/{entryId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await recipient.GetAsync(publicPath + $"/materials/{entryId}/preview")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await owner.PostAsJsonAsync(rootPath + $"/shares/{linkId}/action", new { action = "revoke" })).StatusCode.Should().Be(HttpStatusCode.OK);
            (await Post(recipient, publicPath + "/materials", new { })).Status.Should().Be(HttpStatusCode.Forbidden);

            var statsPath = rootPath + $"/shares/{linkId}";
            var statistics = await owner.GetFromJsonAsync<JsonElement>(statsPath + "/statistics");
            statistics.GetProperty("filesDownloaded").GetInt64().Should().Be(1);
            statistics.GetProperty("failedLogins").GetInt64().Should().BeGreaterThanOrEqualTo(3);
            statistics.GetProperty("timeline").GetArrayLength().Should().BeGreaterThan(0);
            var events = await owner.GetFromJsonAsync<JsonElement>(statsPath + "/events?ip=198.51.100.27");
            events.GetProperty("items").GetArrayLength().Should().BeGreaterThan(0);
            var csv = await owner.GetStringAsync(statsPath + "/events.csv");
            csv.Should().Contain("timestamp,action,outcome").And.Contain("198.51.100.27").And.NotContain(linkPassword);

            var journalPath = $"/api/organizations/{organization.Id}/audit-history/{audit.Id}/activity";
            var journal = await owner.GetFromJsonAsync<JsonElement>(journalPath);
            journal.GetProperty("items").EnumerateArray().Should().Contain(entry => entry.GetProperty("operation").GetString() == "public_download");
            var before = await owner.GetFromJsonAsync<JsonElement>(journalPath + "/verify");
            before.GetProperty("valid").GetBoolean().Should().BeTrue();
            before.GetProperty("checked").GetInt64().Should().BeGreaterThan(0);
            await using (var scope = factory.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await Assert.ThrowsAsync<PostgresException>(() =>
                    db.Database.ExecuteSqlInterpolatedAsync($"UPDATE \"AuditActivityEntries\" SET \"Outcome\" = 'tampered' WHERE \"AuditId\" = {audit.Id}"));

                var yesterday = DateTime.UtcNow.Date.AddDays(-1);
                db.AuditShareEvents.Add(new AuditShareEvent
                {
                    LinkId = linkId, CreatedAt = yesterday, Address = "192.0.2.1", Action = "open", Outcome = "success",
                });
                await db.SaveChangesAsync();
                await AuditJournalRetention.AggregateAndRetainAsync(db, DateTime.UtcNow.Date, DateOnly.FromDateTime(yesterday.AddDays(-1)), default);
                (await db.AuditShareEvents.AnyAsync(e => e.LinkId == linkId && e.Address == "192.0.2.1")).Should().BeFalse();
                (await db.AuditShareDaily.SingleAsync(e => e.LinkId == linkId && e.Day == DateOnly.FromDateTime(yesterday))).Count.Should().Be(1);
                var chainService = scope.ServiceProvider.GetRequiredService<AuditJournal>();
                await chainService.RetainSinceAsync(DateTime.UtcNow.AddSeconds(1), default);
                (await chainService.VerifyAsync(audit.Id, default)).Valid.Should().BeTrue();
            }

            async Task<Guid> Upload(string name)
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, rootPath + "/upload")
                {
                    Content = new ByteArrayContent(Encoding.UTF8.GetBytes("Test material " + name)),
                };
                request.Headers.Add("X-Audit-Material", WebEncoders.Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(new { name, kind = "evidence" })));
                using var response = await owner.SendAsync(request);
                response.StatusCode.Should().Be(HttpStatusCode.OK);
                return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
            }
        }
        finally
        {
            await using var command = new NpgsqlCommand($"DROP DATABASE \"{databaseName}\" WITH (FORCE)", connection);
            await command.ExecuteNonQueryAsync();
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private static async Task<(HttpStatusCode Status, JsonElement Body)> Post(HttpClient client, string path, object payload)
    {
        using var response = await client.PostAsJsonAsync(path, payload);
        return (response.StatusCode, await response.Content.ReadFromJsonAsync<JsonElement>());
    }

    private sealed class PeerFixture : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, run) =>
            {
                if (IPAddress.TryParse(context.Request.Headers["X-Test-Peer"].ToString(), out var address))
                    context.Connection.RemoteIpAddress = address;
                return run(context);
            });
            next(app);
        };
    }
}
