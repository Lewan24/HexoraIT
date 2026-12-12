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
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace HexoraIT.Tests.Integration;

public sealed class AuditRedisFactAttribute : FactAttribute
{
    public AuditRedisFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_REDIS")))
            Skip = "Set HEXORA_AUDIT_TEST_REDIS to a disposable, non-persistent Redis instance.";
    }
}

public sealed class AuditRepositoryTests
{
    [Fact]
    public async Task SessionConfigurationDistinguishesMissingRedisFromMissingOrInvalidKey()
    {
        var options = new AuditRepositoryOptions();
        await using var cache = new AuditSessionCache(Options.Create(options));
        cache.ConfigurationIssue.Should().Be("redis-missing");
        options.Redis = "audit-redis:6379";
        cache.ConfigurationIssue.Should().Be("session-key-missing");
        options.SessionKey = new string('?', 44);
        cache.ConfigurationIssue.Should().Be("session-key-invalid");
        cache.Configured.Should().BeFalse();
        options.SessionKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        cache.ConfigurationIssue.Should().BeNull();
        cache.Configured.Should().BeTrue();
    }

    [AuditRedisFact]
    public async Task EncryptedRepositoryStreamsFilesAndEnforcesVersionAndSessionBoundaries()
    {
        var root = Path.Combine(Path.GetTempPath(), $"hexora-audit-test-{Guid.NewGuid():N}");
        using var original = new SecurityWebApplicationFactory();
        using var factory = original.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["AuditRepository:RootPath"] = root,
                ["AuditRepository:Redis"] = Environment.GetEnvironmentVariable("HEXORA_AUDIT_TEST_REDIS"),
                ["AuditRepository:SessionKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)),
                ["AuditRepository:UnlockAttemptsPerWindow"] = "16",
            })));
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var org = new Organization { Name = "Crypto repository tests" };
        var user = new User { Email = "repository@test.invalid", DisplayName = "Repository editor" };
        var audit = new OrganizationAudit { OrganizationId = org.Id, Title = "Legacy audit", AuditDate = new DateOnly(2026, 12, 12) };
        var other = new OrganizationAudit { OrganizationId = org.Id, Title = "Other audit", AuditDate = audit.AuditDate };
        const string accountPassword = "test account password for reauthentication";
        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await database.Database.EnsureCreatedAsync();
            (user.PasswordHash, user.PasswordSalt) = scope.ServiceProvider.GetRequiredService<IPasswordHasher>().Hash(accountPassword);
            database.AddRange(org, user, audit, other, new UserOrganization { OrganizationId = org.Id, UserId = user.Id, Role = OrgRole.Member });
            await database.SaveChangesAsync();
            var token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>().CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        try
        {
            var path = $"/api/organizations/{org.Id}/audit-history/{audit.Id}/repository";
            var password = "test audit passphrase with enough characters";
            var initialize = await client.PostAsJsonAsync(path + "/initialize", new { password, confirmation = password, understandsLoss = true });
            initialize.StatusCode.Should().Be(HttpStatusCode.NoContent);
            var state = await client.GetFromJsonAsync<JsonElement>(path + "/state");
            state.GetProperty("available").GetBoolean().Should().BeTrue();
            state.GetProperty("availability").GetString().Should().Be("ready");
            state.GetProperty("initialized").GetBoolean().Should().BeTrue();
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be((HttpStatusCode)423);
            (await client.PostAsJsonAsync(path + "/unlock", new { password = "a wrong audit passphrase" })).StatusCode.Should().Be(HttpStatusCode.BadRequest);

            var session = await AuthenticateAsync();
            client.DefaultRequestHeaders.Add("X-Audit-Session", session);
            var folderResult = await client.PostAsJsonAsync(path + "/folders", new { name = "Test evidence folder" });
            folderResult.StatusCode.Should().Be(HttpStatusCode.OK);
            var folder = (await folderResult.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
            var plain = Encoding.UTF8.GetBytes("Readable evidence exists only in authorized memory.");
            var uploaded = await UploadAsync();
            uploaded.StatusCode.Should().Be(HttpStatusCode.OK);
            var file = await uploaded.Content.ReadFromJsonAsync<JsonElement>();
            var fileId = file.GetProperty("id").GetGuid();
            var versionId = file.GetProperty("versionId").GetGuid();
            var withoutConfirmation = await UploadAsync();
            withoutConfirmation.StatusCode.Should().Be(HttpStatusCode.Conflict);
            (await UploadAsync(versionId)).StatusCode.Should().Be(HttpStatusCode.OK);
            var list = await client.GetFromJsonAsync<JsonElement>(path + "/materials?search=evidence");
            list.GetArrayLength().Should().Be(2);
            var versions = await client.GetFromJsonAsync<JsonElement>(path + $"/materials/{fileId}/versions");
            versions.EnumerateArray().Select(v => v.GetProperty("number").GetInt32()).Should().Equal(2, 1);
            versions[1].GetProperty("id").GetGuid().Should().Be(versionId);

            var verified = await client.PostAsync(path + $"/materials/{fileId}/verify", null);
            (await verified.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("valid").GetBoolean().Should().BeTrue();
            var copy = await client.PostAsJsonAsync(path + $"/materials/{folder}/copy", new { name = "Copied folder" });
            copy.StatusCode.Should().Be(HttpStatusCode.OK);
            foreach (var fileName in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
            {
                File.ReadAllBytes(fileName).AsSpan().IndexOf(plain).Should().Be(-1);
                Path.GetFileName(fileName).Should().NotContain("evidence");
            }

            var wrongAudit = $"/api/organizations/{org.Id}/audit-history/{other.Id}/repository/materials";
            (await client.GetAsync(wrongAudit)).StatusCode.Should().Be((HttpStatusCode)423);
            var rotation = await client.PostAsync(path + "/extend", null);
            rotation.StatusCode.Should().Be(HttpStatusCode.OK);
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be((HttpStatusCode)423);
            client.DefaultRequestHeaders.Remove("X-Audit-Session");
            client.DefaultRequestHeaders.Add("X-Audit-Session", (await rotation.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString());
            (await client.PostAsync(path + "/lock", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be((HttpStatusCode)423);
            client.DefaultRequestHeaders.Remove("X-Audit-Session");
            client.DefaultRequestHeaders.Add("X-Audit-Session", await AuthenticateAsync());
            var preview = await client.GetAsync(path + $"/materials/{fileId}/preview");
            preview.StatusCode.Should().Be(HttpStatusCode.OK);
            preview.Content.Headers.ContentType!.MediaType.Should().Be("text/plain");
            preview.Headers.CacheControl!.NoStore.Should().BeTrue();
            (await preview.Content.ReadAsByteArrayAsync()).Should().Equal(plain);

            var zip = await client.PostAsJsonAsync(path + "/zip", new
            {
                auditPassword = password, accountPassword, wholeRepository = false, materialIds = new[] { folder },
                includeManifest = true,
            });
            zip.StatusCode.Should().Be(HttpStatusCode.OK);
            using (var archive = new ZipFile(new MemoryStream(await zip.Content.ReadAsByteArrayAsync())) { Password = password })
            {
                var entry = archive.GetEntry("Test evidence folder/evidence.txt");
                entry.AESKeySize.Should().Be(256);
                archive.GetEntry("manifest.json").AESKeySize.Should().Be(256);
                await using var saved = new MemoryStream();
                await archive.GetInputStream(entry).CopyToAsync(saved);
                saved.ToArray().Should().Equal(plain);
            }
            (await client.PostAsJsonAsync(path + "/zip", new
            {
                auditPassword = password, accountPassword, wholeRepository = true, plaintext = true, confirmPlaintext = true,
            })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            client.DefaultRequestHeaders.Remove("X-Audit-Session");
            client.DefaultRequestHeaders.Add("X-Audit-Session", await AuthenticateAsync());

            var exported = await client.PostAsJsonAsync(path + $"/materials/{fileId}/download", new { mode = "encrypted", auditPassword = password });
            exported.StatusCode.Should().Be(HttpStatusCode.OK);
            using (var import = new MultipartFormDataContent())
            {
                import.Add(JsonContent.Create(new { name = "imported.txt", kind = "evidence", exportPassword = password }), "metadata");
                import.Add(new ByteArrayContent(await exported.Content.ReadAsByteArrayAsync()), "container", "evidence.hxaudit");
                var imported = await client.PostAsync(path + "/import", import);
                imported.StatusCode.Should().Be(HttpStatusCode.OK);
            }
            var decrypted = await client.PostAsJsonAsync(path + $"/materials/{fileId}/download", new { mode = "plaintext", auditPassword = password });
            decrypted.StatusCode.Should().Be(HttpStatusCode.OK);
            (await decrypted.Content.ReadAsByteArrayAsync()).Should().Equal(plain);

            const string newPassword = "a newly selected audit password for tests";
            var rejectedPasswordChange = await client.PostAsJsonAsync(path + "/change-password", new
            {
                auditPassword = password, accountPassword = "wrong account confirmation", newPassword, confirmation = newPassword,
            });
            rejectedPasswordChange.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be(HttpStatusCode.OK);
            var changed = await client.PostAsJsonAsync(path + "/change-password", new
            {
                auditPassword = password, accountPassword, newPassword, confirmation = newPassword,
            });
            changed.StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be((HttpStatusCode)423);
            (await client.PostAsJsonAsync(path + "/unlock", new { password })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            client.DefaultRequestHeaders.Remove("X-Audit-Session");
            client.DefaultRequestHeaders.Add("X-Audit-Session", await AuthenticateAsync(newPassword));
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be(HttpStatusCode.OK);
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.AuditUnlockSessions.Where(s => s.AuditId == audit.Id)
                    .ExecuteUpdateAsync(set => set.SetProperty(s => s.ExpiresAt, DateTime.UtcNow.AddMinutes(-1)));
            }
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be((HttpStatusCode)423);
            client.DefaultRequestHeaders.Remove("X-Audit-Session");
            client.DefaultRequestHeaders.Add("X-Audit-Session", await AuthenticateAsync(newPassword));
            (await client.PostAsync("/api/auth/logout", null)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await client.GetAsync(path + "/materials")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

            async Task<string> AuthenticateAsync(string? supplied = null)
            {
                var response = await client.PostAsJsonAsync(path + "/unlock", new { password = supplied ?? password });
                response.StatusCode.Should().Be(HttpStatusCode.OK);
                return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
            }

            async Task<HttpResponseMessage> UploadAsync(Guid? expectedVersion = null)
            {
                using var upload = new HttpRequestMessage(HttpMethod.Post, path + "/upload") { Content = new ByteArrayContent(plain) };
                var metadata = JsonSerializer.SerializeToUtf8Bytes(new { name = "evidence.txt", kind = "evidence", parentId = folder, expectedVersion });
                upload.Headers.Add("X-Audit-Material", WebEncoders.Base64UrlEncode(metadata));
                return await client.SendAsync(upload);
            }
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }
}
