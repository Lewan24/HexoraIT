using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HexoraIT.Tests.Integration;

public sealed class OrganizationAuditEndpointsTests
{
    [Fact]
    public async Task WorkspaceSupportsClosingReopeningAndOptimisticConcurrency()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var organization = new Organization { Name = "Workspace organization" };
        var other = new Organization { Name = "Separate organization" };
        var member = new User { Email = "audit-workspace@test.invalid", DisplayName = "Audit owner" };
        var reader = new User { Email = "audit-workspace-reader@test.invalid", DisplayName = "Audit reader" };
        string memberToken, readerToken;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.AddRange(organization, other, member, reader,
                new UserOrganization { OrganizationId = organization.Id, UserId = member.Id, Role = OrgRole.Member },
                new UserOrganization { OrganizationId = other.Id, UserId = member.Id, Role = OrgRole.Member },
                new UserOrganization { OrganizationId = organization.Id, UserId = reader.Id, Role = OrgRole.ReadOnly });
            await db.SaveChangesAsync();
            var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
            memberToken = jwt.CreateToken(member.Id, member.Email, member.SystemRole, member.SecurityStamp);
            readerToken = jwt.CreateToken(reader.Id, reader.Email, reader.SystemRole, reader.SecurityStamp);
        }

        var audit = Guid.NewGuid();
        var path = $"/api/organizations/{organization.Id}/audit-history/{audit}";
        var input = new HexoraITApi.Domain.Dtos.SaveOrganizationAuditDto("Quarterly review", new DateOnly(2026, 12, 12),
            "paused", "IT-42", "Auditee", "Internal", "Networks", "Quarterly controls", "Team", "Internal notes",
            new DateOnly(2026, 12, 10), new DateOnly(2026, 12, 13), null, null);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", memberToken);
        var created = await client.PostAsJsonAsync(path, input);
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var record = await created.Content.ReadFromJsonAsync<HexoraITApi.Domain.Dtos.OrganizationAuditDetailsDto>();
        record!.Status.Should().Be("paused");
        record.Number.Should().Be("IT-42");
        record.CreatedAt.Should().NotBeNull();
        var repository = await client.GetFromJsonAsync<JsonElement>(path + "/repository/state");
        repository.GetProperty("available").GetBoolean().Should().BeFalse();
        repository.GetProperty("availability").GetString().Should().Be("configuration-required");
        repository.GetProperty("configurationIssue").GetString().Should().Be("redis-missing");
        var revision = record.Revision;
        (await client.GetAsync($"/api/organizations/{other.Id}/audit-history/{audit}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        var archived = await client.PutAsJsonAsync(path, input with { Status = "archived", Revision = revision });
        archived.StatusCode.Should().Be(HttpStatusCode.OK);
        var archivedRecord = await archived.Content.ReadFromJsonAsync<HexoraITApi.Domain.Dtos.OrganizationAuditDetailsDto>();
        (await client.PutAsJsonAsync(path, input with { Status = "in-progress", Revision = revision }))
            .StatusCode.Should().Be(HttpStatusCode.Conflict);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", readerToken);
        (await client.GetAsync(path)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PutAsJsonAsync(path, input with { Status = "in-progress", Revision = archivedRecord!.Revision }))
            .StatusCode.Should().Be(HttpStatusCode.Forbidden);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", memberToken);
        (await client.PutAsJsonAsync(path, input with { Status = "in-progress", Revision = archivedRecord!.Revision }))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        var history = await client.GetFromJsonAsync<JsonElement>(path + "/updates");
        history.GetProperty("items").EnumerateArray().Select(update => update.GetProperty("status").GetString())
            .Should().Equal("in-progress", "archived", "paused");

        var indexPath = $"/api/organizations/{organization.Id}/audit-history";
        var planned = Guid.NewGuid();
        (await client.PostAsJsonAsync($"{indexPath}/{planned}",
            input with { Status = "planned", AuditDate = new DateOnly(2026, 12, 14) })).StatusCode.Should().Be(HttpStatusCode.Created);
        (await client.PostAsJsonAsync($"{indexPath}/{Guid.NewGuid()}",
            input with { Status = "paused", AuditDate = new DateOnly(2026, 12, 15) })).StatusCode.Should().Be(HttpStatusCode.Created);
        var actionable = await client.GetFromJsonAsync<JsonElement>(indexPath + "?actionable=true");
        actionable.GetProperty("items").EnumerateArray().Select(item => item.GetProperty("id").GetGuid())
            .Should().Equal(audit, planned);
    }

    [Fact]
    public async Task AuditsRetainUpdatesAndFilesWithOrganizationPermissions()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var organization = new Organization { Name = "Audit organization" };
        var other = new Organization { Name = "Other organization" };
        var tokens = new Dictionary<OrgRole, string>();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
            db.AddRange(organization, other);
            foreach (var role in new[] { OrgRole.Member, OrgRole.ReadOnly })
            {
                var user = new User { Email = $"audit-{role}@test.invalid", DisplayName = $"Audit {role}" };
                db.AddRange(user, new UserOrganization { OrganizationId = organization.Id, UserId = user.Id, Role = role },
                    new UserOrganization { OrganizationId = other.Id, UserId = user.Id, Role = role });
                tokens[role] = jwt.CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
            }
            await db.SaveChangesAsync();
        }

        var endpoint = $"/api/organizations/{organization.Id}/audit-history";
        var otherEndpoint = $"/api/organizations/{other.Id}/audit-history";
        var audit = Guid.NewGuid();
        var initialUpdate = Guid.NewGuid();
        var initialPath = $"{endpoint}/{audit}/updates/{initialUpdate}";
        const string json = """{"schema":2}""";
        const string pdf = "%PDF-1.7\n";
        void ActAs(OrgRole role) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokens[role]);

        ActAs(OrgRole.Member);
        using (var invalid = Form("in-progress", "Audit sample", "invalid.json", "not JSON"))
            (await client.PostAsync(initialPath, invalid)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.GetFromJsonAsync<JsonElement>(endpoint)).GetProperty("items").GetArrayLength().Should().Be(0);

        using (var initial = Form("in-progress", "Audit sample"))
            (await client.PostAsync(initialPath, initial)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        using (var retry = Form("in-progress", "Audit sample"))
            (await client.PostAsync(initialPath, retry)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        using (var refused = Form("completed", null, "final.pdf", pdf))
            (await client.PostAsync($"{endpoint}/{audit}/updates/{Guid.NewGuid()}", refused)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using (var update = Form("completed"))
            (await client.PostAsync($"{endpoint}/{audit}/updates/{Guid.NewGuid()}", update)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var bytes = Encoding.UTF8.GetBytes(json);
            db.OrganizationAuditAttachments.Add(new OrganizationAuditAttachment
            {
                UpdateId = initialUpdate, FileName = "draft.json", Content = bytes, Size = bytes.Length,
            });
            await db.SaveChangesAsync();
        }

        ActAs(OrgRole.ReadOnly);
        var index = (await client.GetFromJsonAsync<JsonElement>(endpoint)).GetProperty("items");
        index.GetArrayLength().Should().Be(1);
        index[0].GetProperty("status").GetString().Should().Be("completed");

        var history = (await client.GetFromJsonAsync<JsonElement>($"{endpoint}/{audit}/updates")).GetProperty("items");
        history.GetArrayLength().Should().Be(2);
        history[0].GetProperty("author").GetString().Should().Be("Audit Member");
        history[1].GetProperty("status").GetString().Should().Be("in-progress");
        var attachmentId = history[1].GetProperty("attachments")[0].GetProperty("id").GetGuid();
        using var download = await client.GetAsync($"{endpoint}/{audit}/attachments/{attachmentId}");
        download.StatusCode.Should().Be(HttpStatusCode.OK);
        download.Content.Headers.ContentDisposition!.DispositionType.Should().Be("attachment");
        (await download.Content.ReadAsStringAsync()).Should().Be(json);
        (await client.GetAsync($"{otherEndpoint}/{audit}/attachments/{attachmentId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"{otherEndpoint}/{audit}/updates")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        using var denied = Form("planned");
        (await client.PostAsync($"{endpoint}/{audit}/updates/{Guid.NewGuid()}", denied)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        const string archivedFilter = "?archived=true";
        var archivePath = $"{endpoint}/{audit}/updates/{Guid.NewGuid()}";
        using (var archive = Form("archived"))
            (await client.PostAsync(archivePath, archive)).StatusCode.Should().Be(HttpStatusCode.Forbidden);

        ActAs(OrgRole.Member);
        using (var archive = Form("archived"))
        {
            archive.Add(new StringContent("Audit called off"), "note");
            (await client.PostAsync(archivePath, archive)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        }

        ActAs(OrgRole.ReadOnly);
        (await client.GetFromJsonAsync<JsonElement>(endpoint)).GetProperty("items").GetArrayLength().Should().Be(0);
        var archived = (await client.GetFromJsonAsync<JsonElement>(endpoint + archivedFilter)).GetProperty("items");
        archived.GetArrayLength().Should().Be(1);
        archived[0].GetProperty("id").GetGuid().Should().Be(audit);
        archived[0].GetProperty("status").GetString().Should().Be("archived");
        (await client.GetFromJsonAsync<JsonElement>(otherEndpoint + archivedFilter)).GetProperty("items").GetArrayLength().Should().Be(0);
        var archivedHistory = (await client.GetFromJsonAsync<JsonElement>($"{endpoint}/{audit}/updates")).GetProperty("items");
        archivedHistory.GetArrayLength().Should().Be(3);
        archivedHistory[0].GetProperty("note").GetString().Should().Be("Audit called off");
        (await client.GetStringAsync($"{endpoint}/{audit}/attachments/{attachmentId}")).Should().Be(json);

        ActAs(OrgRole.Member);
        using (var restore = Form("in-progress"))
            (await client.PostAsync($"{endpoint}/{audit}/updates/{Guid.NewGuid()}", restore)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.GetFromJsonAsync<JsonElement>(endpoint + archivedFilter)).GetProperty("items").GetArrayLength().Should().Be(0);
        var restored = (await client.GetFromJsonAsync<JsonElement>(endpoint)).GetProperty("items");
        restored.GetArrayLength().Should().Be(1);
        restored[0].GetProperty("status").GetString().Should().Be("in-progress");
        var restoredHistory = (await client.GetFromJsonAsync<JsonElement>($"{endpoint}/{audit}/updates")).GetProperty("items");
        restoredHistory.GetArrayLength().Should().Be(4);
        restoredHistory[1].GetProperty("status").GetString().Should().Be("archived");
    }

    private static MultipartFormDataContent Form(string status, string? title = null, string? fileName = null, string? content = null)
    {
        var form = new MultipartFormDataContent { { new StringContent(status), "status" } };
        if (title is not null)
        {
            form.Add(new StringContent(title), "title");
            form.Add(new StringContent("2026-11-24"), "auditDate");
        }
        if (fileName is not null) form.Add(new StringContent(content!), "files", fileName);
        return form;
    }
}
