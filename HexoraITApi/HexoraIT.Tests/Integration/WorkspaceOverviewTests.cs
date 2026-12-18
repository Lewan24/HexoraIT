using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace HexoraIT.Tests.Integration;

public class WorkspaceOverviewTests
{
    [Fact]
    public async Task OverviewRespectsMembershipArchiveModulesAndRecordOverrides()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        const string path = "/api/workspace-overview";
        (await client.GetAsync(path)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var user = new User { Email = "overview@test.invalid", DisplayName = "Member" };
        var first = new Organization { Name = "First", HiddenModules = ["plans"] };
        var second = new Organization { Name = "Second" };
        var archived = new Organization { Name = "Old", IsArchived = true };
        var other = new Organization { Name = "Other" };
        var denied = Guid.NewGuid();
        var role = new OrganizationRole { Name = "Limited", OrganizationId = first.Id };
        role.Permissions.Add(new RolePermission { Resource = "dashboard", CanRead = true });
        foreach (var resource in new[] { "tasks", "plans", "audit-history" })
        {
            role.Permissions.Add(new RolePermission { Resource = resource, CanRead = true });
            role.Permissions.Add(new RolePermission { Resource = resource, ResourceId = denied, CanRead = false });
        }
        db.AddRange(user, first, second, archived, other, role,
            new UserOrganization { OrganizationId = first.Id, UserId = user.Id, CustomRoleId = role.Id },
            new UserOrganization { OrganizationId = second.Id, UserId = user.Id },
            new UserOrganization { OrganizationId = archived.Id, UserId = user.Id },
            new WorkTask { OrganizationId = first.Id, Id = denied, Title = "Denied" },
            new OrganizationAudit { OrganizationId = first.Id, Id = denied, Title = "Denied" },
            new OrganizationAudit { OrganizationId = first.Id, Title = "Audit" },
            new Plan { OrganizationId = first.Id, Title = "Hidden" },
            new Incident { OrganizationId = first.Id, Title = "Restricted" },
            new Incident { OrganizationId = second.Id, Title = "Incident" },
            new Contract { OrganizationId = second.Id, Name = "Renewal",
                Service = new ExternalService("Other", "Other", RenewalDate: DateOnly.FromDateTime(DateTime.UtcNow)) },
            new WorkTask { OrganizationId = second.Id, Status = WorkTaskStatus.Done, Title = "Done" });
        foreach (var org in new[] { first, second, archived, other })
            db.Add(new WorkTask { OrganizationId = org.Id, Title = org.Name });
        await db.SaveChangesAsync();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp));
        var result = await client.GetFromJsonAsync<JsonElement[]>(path);
        result!.Select(row => row.GetProperty("title").GetString()).Should().BeEquivalentTo("First", "Second", "Audit", "Incident", "Renewal");
    }
}
