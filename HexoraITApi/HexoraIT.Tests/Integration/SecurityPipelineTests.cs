using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace HexoraIT.Tests.Integration;

public sealed class SecurityPipelineTests
{
    [Theory]
    [InlineData("/api/discussions", 8)]
    [InlineData("/api/incidents", 6)]
    [InlineData("/api/inventory", 5)]
    [InlineData("/api/knowledge", 8)]
    [InlineData("/api/licenses", 6)]
    [InlineData("/api/plans", 5)]
    public void ContentMinimalApis_RegisterEveryOperationAsAuthorizedEndpoint(string routePrefix, int expectedCount)
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith(routePrefix, StringComparison.Ordinal) == true)
            .ToList();

        endpoints.Should().HaveCount(expectedCount);
        endpoints.Should().AllSatisfy(endpoint =>
            endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Theory]
    [InlineData("/api/projects", 5)]
    [InlineData("/api/tasks", 7)]
    [InlineData("/api/subnets", 10)]
    public void ProjectTaskAndSubnetMinimalApis_AuthorizeEveryOperation(string routePrefix, int expectedCount)
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith(routePrefix, StringComparison.Ordinal) == true)
            .ToList();
        endpoints.Should().HaveCount(expectedCount);
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Theory]
    [InlineData("/api/organizations/{organizationId:guid}/private-notes", 4)]
    [InlineData("/api/dashboard-layout", 3)]
    [InlineData("/api/files", 14)]
    public void PersonalizationAndFileMinimalApis_AuthorizeEveryOperation(string routePrefix, int expectedCount)
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith(routePrefix, StringComparison.Ordinal) == true)
            .ToList();
        endpoints.Should().HaveCount(expectedCount);
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Theory]
    [InlineData("/api/passwords", 16)]
    [InlineData("/api/contracts", 8)]
    [InlineData("/api/warranties", 8)]
    public void SensitiveAndDocumentMinimalApis_AuthorizeEveryOperation(string routePrefix, int expectedCount)
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith(routePrefix, StringComparison.Ordinal) == true).ToList();
        endpoints.Should().HaveCount(expectedCount);
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public async Task DashboardLayout_ReturnsNoContentUntilSavedAndAfterReset()
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User { Email = "dashboard@test.local", DisplayName = "Dashboard", PasswordHash = [1], PasswordSalt = [1] };
        var organization = new Organization { Name = "Dashboard organization" };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.AddRange(user, organization);
            db.UserOrganizations.Add(new UserOrganization { UserId = user.Id, OrganizationId = organization.Id, Role = OrgRole.Owner });
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
                .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var path = $"/api/dashboard-layout?organizationId={organization.Id}";
        using var first = await client.GetAsync(path);
        first.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await first.Content.ReadAsByteArrayAsync()).Should().BeEmpty();

        using var saved = await client.PutAsJsonAsync(path, new { sectionOrder = new[] { "assets" }, hiddenSections = Array.Empty<string>(), maxItems = 8 });
        saved.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var loaded = await client.GetAsync(path);
        loaded.StatusCode.Should().Be(HttpStatusCode.OK);
        (await loaded.Content.ReadFromJsonAsync<HexoraITApi.Domain.Dtos.DashboardLayoutDto>())!.MaxItems.Should().Be(8);

        using var reset = await client.DeleteAsync(path);
        reset.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var afterReset = await client.GetAsync(path);
        afterReset.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Theory]
    [InlineData("files")]
    [InlineData("contracts")]
    [InlineData("warranties")]
    public async Task MultipartUpload_CanBeDownloadedAndListed(string module)
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User { Email = "upload@test.local", DisplayName = "Uploader", PasswordHash = [1], PasswordSalt = [1] };
        var organization = new Organization { Name = "Uploads" };
        var device = new Asset { OrganizationId = organization.Id, Name = "Printer" };
        var contract = new Contract { OrganizationId = organization.Id, Name = "Contract" };
        var warranty = new WarrantyItem { OrganizationId = organization.Id, Name = "Warranty" };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.AddRange(user, organization, contract, warranty, device);
            db.UserOrganizations.Add(new UserOrganization { UserId = user.Id, OrganizationId = organization.Id, Role = OrgRole.Owner });
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
                .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var path = module switch
        {
            "files" => $"/api/files/upload?organizationId={organization.Id}",
            "contracts" => $"/api/contracts/{contract.Id}/document",
            _ => $"/api/warranties/{warranty.Id}/document"
        };
        var bytes = "%PDF-1.7\nupload regression"u8.ToArray();
        using var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(bytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(content, "file", "document.pdf");
        var response = await client.PostAsync(path, form);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var id = body.RootElement.GetProperty("id").GetGuid();
        var download = await client.GetAsync(module == "files" ? $"/api/files/{id}/download" : $"/api/{module}/{id}/document");
        download.StatusCode.Should().Be(HttpStatusCode.OK);
        (await download.Content.ReadAsByteArrayAsync()).Should().Equal(bytes);
        if (module == "files")
        {
            using var link = await client.PatchAsJsonAsync($"/api/files/{id}/assets", new { assetIds = new[] { device.Id } });
            link.StatusCode.Should().Be(HttpStatusCode.NoContent);
            using var preview = await client.GetAsync($"/api/files/{id}/content");
            preview.StatusCode.Should().Be(HttpStatusCode.OK);
            preview.Headers.CacheControl!.NoStore.Should().BeTrue();
            var version = preview.Headers.ETag!.Tag.Trim('"');
            using var edit = new MultipartFormDataContent();
            edit.Add(new ByteArrayContent("%PDF-1.7\nedited"u8.ToArray()), "file", "document.pdf");
            using var save = await client.PostAsync($"/api/files/{id}/replace?revision={version}", edit);
            save.StatusCode.Should().Be(HttpStatusCode.OK);
            var linked = await client.GetFromJsonAsync<List<StoredFileDto>>($"/api/files?organizationId={organization.Id}&assetId={device.Id}");
            linked!.Single().AssetIds.Should().Equal(device.Id);
            using var stale = await client.PostAsync($"/api/files/{id}/replace?revision={version}", edit);
            stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
            using var saved = await client.GetAsync($"/api/files/{id}/content");
            saved.Headers.ETag.Should().NotBe(preview.Headers.ETag);
            (await saved.Content.ReadAsStringAsync()).Should().Be("%PDF-1.7\nedited");
        }
        (await client.GetAsync($"/api/{module}?organizationId={organization.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.DeleteAsync($"/api/{module}/{id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public void FileExplorerMinimalApi_AuthorizesAllOperationsAndKeepsUploadLimit()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/files", StringComparison.Ordinal) == true).ToList();
        endpoints.Should().HaveCount(14);
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
        foreach (var route in new[] { "/api/files/upload", "/api/files/{id:guid}/replace" })
            endpoints.Single(endpoint => endpoint.RoutePattern.RawText == route)
                .Metadata.GetMetadata<Microsoft.AspNetCore.Http.Metadata.IRequestSizeLimitMetadata>()?.MaxRequestBodySize
                .Should().Be(FileUploadSecurity.MaxRequestBytes);
        factory.Services.GetRequiredService<IOptions<Microsoft.AspNetCore.Http.Features.FormOptions>>()
            .Value.MultipartBodyLengthLimit.Should().Be(HexoraITApi.Application.DataTransfer.ArchiveSchema.MaxArchiveBytes + 1024 * 1024);
    }

    [Fact]
    public void AdminMinimalApi_RequiresAdminPolicyOnEveryOperation()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/admin", StringComparison.Ordinal) == true).ToList();
        endpoints.Should().HaveCount(22);
        endpoints.Count(e => e.RoutePattern.RawText == "/api/admin/email-settings/policy").Should().Be(2);
        endpoints.Should().ContainSingle(endpoint => endpoint.RoutePattern.RawText == "/api/admin/users/{id:guid}");
        endpoints.Should().AllSatisfy(endpoint =>
            endpoint.Metadata.GetOrderedMetadata<IAuthorizeData>().Should().Contain(item => item.Policy == "AdminOnly"));
    }

    [Fact]
    public void ClientReportMinimalApi_RequiresAuthorization()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoint = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Single(item => item.RoutePattern.RawText == "/api/organizations/{organizationId:guid}/reports");
        endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull();
    }

    [Fact]
    public void OrganizationMinimalApi_AuthorizesEveryOperation()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/organizations", StringComparison.Ordinal) == true &&
                endpoint.RoutePattern.RawText != "/api/organizations/{organizationId:guid}/reports" &&
                !endpoint.RoutePattern.RawText!.Contains("/private-notes") &&
                !endpoint.RoutePattern.RawText!.Contains("/roles") && !endpoint.RoutePattern.RawText.Contains("/permissions") &&
                !endpoint.RoutePattern.RawText.Contains("/clients") && !endpoint.RoutePattern.RawText.Contains("/role-resources") &&
                !endpoint.RoutePattern.RawText.EndsWith("/role", StringComparison.Ordinal))
            .ToList();
        endpoints.Should().HaveCount(73);
        endpoints.Should().ContainSingle(endpoint => endpoint.RoutePattern.RawText == "/api/organizations/{id:guid}/member-candidates");
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public void OrganizationRoleMinimalApi_AuthorizesEveryOperation()
    {
        using var factory = new SecurityWebApplicationFactory();
        var prefix = "/api/organizations/{organizationId:guid}";
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints.OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText is { } route && route.StartsWith(prefix, StringComparison.Ordinal) &&
                (route == $"{prefix}/permissions" || route.Contains("/roles", StringComparison.Ordinal) ||
                 route.Contains("/role-resources/", StringComparison.Ordinal) || route.Contains("/clients", StringComparison.Ordinal) ||
                 route.EndsWith("/role", StringComparison.Ordinal)))
            .ToList();
        endpoints.Should().HaveCount(14);
        endpoints.Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public void GroupMinimalApi_RegistersAllOperationsAsAuthorizedEndpoints()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/groups", StringComparison.Ordinal) == true)
            .ToList();

        endpoints.Should().HaveCount(5);
        endpoints.SelectMany(endpoint =>
                endpoint.Metadata.GetMetadata<Microsoft.AspNetCore.Routing.HttpMethodMetadata>()?.HttpMethods ?? [])
            .Should().BeEquivalentTo(new[] { "GET", "GET", "POST", "PUT", "DELETE" });
        endpoints.Should().AllSatisfy(endpoint =>
            endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public void ContactMinimalApi_RegistersAllOperationsAsAuthorizedEndpoints()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/contacts", StringComparison.Ordinal) == true)
            .ToList();

        endpoints.Should().HaveCount(6);
        endpoints.SelectMany(endpoint =>
                endpoint.Metadata.GetMetadata<Microsoft.AspNetCore.Routing.HttpMethodMetadata>()?.HttpMethods ?? [])
            .Should().BeEquivalentTo(new[] { "GET", "GET", "POST", "PUT", "DELETE", "PATCH" });
        endpoints.Should().AllSatisfy(endpoint =>
            endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public void AssetMinimalApi_RegistersAllOperationsAsAuthorizedEndpoints()
    {
        using var factory = new SecurityWebApplicationFactory();
        var endpoints = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/assets", StringComparison.Ordinal) == true)
            .ToList();

        endpoints.Should().HaveCount(24);
        endpoints.SelectMany(endpoint =>
                endpoint.Metadata.GetMetadata<Microsoft.AspNetCore.Routing.HttpMethodMetadata>()?.HttpMethods ?? [])
            .Should().BeEquivalentTo(new[] { "GET", "GET", "POST", "PUT", "DELETE", "PATCH", "GET", "POST", "DELETE", "GET", "GET", "POST", "PATCH", "PUT", "DELETE", "PUT", "PUT", "GET", "PUT", "PUT", "PUT", "GET", "PUT", "PUT" });
        endpoints.Should().AllSatisfy(endpoint =>
            endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public void AuthMinimalApi_RegistersEveryRouteWithRequiredSecurityMetadata()
    {
        using var factory = new SecurityWebApplicationFactory();
        var routes = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText?.StartsWith("/api/auth", StringComparison.Ordinal) == true)
            .ToList();

        routes.Should().HaveCount(10);
        routes.Select(endpoint => endpoint.RoutePattern.RawText).Distinct().Should().BeEquivalentTo(
            "/api/auth/register",
            "/api/auth/confirm-email",
            "/api/auth/forgot-password",
            "/api/auth/reset-password",
            "/api/auth/login",
            "/api/auth/switch-org",
            "/api/auth/logout",
            "/api/auth/me",
            "/api/auth/change-password");
        routes.Single(endpoint => endpoint.RoutePattern.RawText == "/api/auth/register")
            .Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName
            .Should().Be("authentication");
        routes.Single(endpoint => endpoint.RoutePattern.RawText == "/api/auth/login")
            .Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName
            .Should().Be("authentication");
        routes.Where(endpoint => endpoint.RoutePattern.RawText is "/api/auth/confirm-email" or "/api/auth/forgot-password" or "/api/auth/reset-password")
            .Should().AllSatisfy(endpoint => endpoint.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName.Should().Be("authentication"));
        routes.Where(endpoint => endpoint.RoutePattern.RawText is
                "/api/auth/me" or "/api/auth/switch-org" or "/api/auth/change-password" or "/api/auth/logout")
            .Should().AllSatisfy(endpoint =>
                endpoint.Metadata.GetMetadata<IAuthorizeData>().Should().NotBeNull());
    }

    [Fact]
    public async Task VersionMinimalApi_PreservesThePublicContract()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });

        var response = await client.GetAsync("/api/version");
        var configuredVersion = factory.Services.GetRequiredService<IOptions<HexoraITApi.Domain.AppSettings>>()
            .Value.CurrentVersion;

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/json");
        (await response.Content.ReadFromJsonAsync<string>()).Should().Be(configuredVersion);

        var routes = factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>()
            .Endpoints
            .OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Select(endpoint => endpoint.RoutePattern.RawText);
        routes.Should().Contain("/api/version/latest");
    }

    [Fact]
    public void ForwardedHeaders_DoNotTrustAnyProxyByDefault()
    {
        using var factory = new SecurityWebApplicationFactory();

        var options = factory.Services.GetRequiredService<IOptions<ForwardedHeadersOptions>>().Value;

        options.ForwardLimit.Should().Be(1);
        options.ForwardedHeaders.Should().Be(ForwardedHeaders.None);
        options.KnownProxies.Should().BeEmpty();
        options.KnownIPNetworks.Should().BeEmpty();
    }

    [Fact]
    public async Task AuthenticationEndpoints_RejectInvalidLengthsBeforeActionExecution()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });

        var login = await client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "person@example.test",
            password = new string('x', 201)
        });
        var registration = await client.PostAsJsonAsync("/api/auth/register", new
        {
            email = "person@example.test",
            password = new string('x', 14),
            displayName = "Person"
        });

        login.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        registration.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        login.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        using var problem = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors").TryGetProperty("Password", out _).Should().BeTrue();
    }

    [Fact]
    public async Task NetworkProjectUpload_RejectsUnrelatedJsonAndListsValidProjectsSeparately()
    {
        using var factory = new SecurityWebApplicationFactory();
        var organization = new Organization { Name = "Network project tests" };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            var user = new User { Email = "network-project@test.local", DisplayName = "Owner", PasswordHash = [1], PasswordSalt = [1] };
            db.AddRange(user, organization, new UserOrganization { UserId = user.Id, OrganizationId = organization.Id, Role = OrgRole.Owner });
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>().CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var query = $"organizationId={organization.Id}";
        async Task<HttpStatusCode> Upload(string json)
        {
            using var form = new MultipartFormDataContent();
            form.Add(new StringContent(json), "file", "project.json");
            using var response = await client.PostAsync($"/api/files/upload?{query}&networkProject=true", form);
            return response.StatusCode;
        }

        (await Upload("{}")).Should().Be(HttpStatusCode.BadRequest);
        (await Upload("""{"name":"Office","devices":[],"links":[]}""")).Should().Be(HttpStatusCode.OK);
        using var ordinaryFiles = JsonDocument.Parse(await client.GetStringAsync($"/api/files?{query}"));
        using var projects = JsonDocument.Parse(await client.GetStringAsync($"/api/files?{query}&networkProjects=true"));
        ordinaryFiles.RootElement.GetArrayLength().Should().Be(0);
        projects.RootElement.GetArrayLength().Should().Be(1);
        projects.RootElement[0].GetProperty("name").GetString().Should().Be("project.json");
    }

    [Fact]
    public async Task AssetEndpoint_RejectsOversizedTagsBeforeDatabaseWrite()
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User
        {
            Email = "asset-limit@test.local",
            DisplayName = "Asset Limit",
            PasswordHash = [1],
            PasswordSalt = [1]
        };
        var organization = new Organization { Name = "Asset Limits" };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.AddRange(user, organization);
            db.UserOrganizations.Add(new UserOrganization
            {
                UserId = user.Id,
                OrganizationId = organization.Id,
                Role = OrgRole.Owner
            });
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
                .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var response = await client.PostAsJsonAsync($"/api/assets?organizationId={organization.Id}", new
        {
            name = "Bounded asset",
            type = 0,
            status = 0,
            location = "",
            owner = "",
            ip = "",
            tags = Enumerable.Range(0, 101).Select(index => $"tag-{index}"),
            notes = "",
            serial = (string?)null
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        using var verificationScope = factory.Services.CreateScope();
        (await verificationScope.ServiceProvider.GetRequiredService<AppDbContext>().Assets.CountAsync())
            .Should().Be(0);
    }

    [Fact]
    public async Task AccountInboxCombinesActiveOrganizationsAndFiltersRecords()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var user = new User { Email = "reader@test.local", DisplayName = "Reader" };
        var actor = new User { Email = "actor@test.local", DisplayName = "Actor" };
        db.AddRange(user, actor);
        foreach (var name in new[] { "A", "B", "Archived", "Foreign", "Hidden" })
        {
            var org = new Organization { Name = name, IsArchived = name == "Archived" };
            var asset = new Asset { Name = name, OrganizationId = org.Id };
            db.AddRange(org, asset, new HexoraITApi.Domain.Entities.License { OrganizationId = org.Id, Type = LicenseType.Subscription,
                Status = LicenseStatus.Expiring });
            if (name != "Foreign")
                db.UserOrganizations.Add(new() { User = user, Organization = org,
                    CustomRole = name == "Hidden" ? new OrganizationRole { Organization = org, Name = "Restricted" } : null });
            db.MentionNotices.Add(new() { OrganizationId = org.Id, Resource = "assets", RecordId = asset.Id,
                ActorId = actor.Id, RecipientId = user.Id, MailPending = false });
        }
        await db.SaveChangesAsync();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
            .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var result = await client.GetFromJsonAsync<JsonElement>("/api/discussions/inbox");
        foreach (var key in new[] { "items", "licenses" })
            Assert.Equal(new[] { "A", "B" }, result.GetProperty(key).EnumerateArray()
                .Select(x => x.GetProperty("organizationName").GetString()).Order());
    }

    [Fact]
    public async Task DiscussionFollowsReportAccessAndKeepsReadStatePerRecipient()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Support" };
        var staff = new User { Email = "staff@test.local", DisplayName = "Staff" };
        var reporter = new User { Email = "client@test.local", DisplayName = "Client", SystemRole = SystemRole.Client };
        var outsider = new User { Email = "other@test.local", DisplayName = "Other", SystemRole = SystemRole.Client };
        var task = new WorkTask { OrganizationId = org.Id, CreatedByUserId = reporter.Id, Title = "Printer" };
        db.AddRange(org, task);
        foreach (var u in new[] { staff, reporter, outsider })
            db.UserOrganizations.Add(new() { User = u, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        void Act(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            scope.ServiceProvider.GetRequiredService<IJwtTokenService>().CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));
        var root = $"/api/discussions/{org.Id}";
        var url = $"{root}/tasks/{task.Id}";
        Act(staff);
        var thread = await client.GetFromJsonAsync<JsonElement>(url);
        var people = thread.GetProperty("people").EnumerateArray().ToList();
        var tag = Assert.Single(people).GetProperty("handle").GetString();
        var post = await client.PostAsJsonAsync(url, new { body = $"@{tag} check?" });
        post.EnsureSuccessStatusCode();
        var comment = await post.Content.ReadFromJsonAsync<Guid>();
        async Task<Dictionary<Guid, int>> Counts()
        {
            var response = await client.PostAsJsonAsync(root + "/tasks/counts", new[] { task.Id, task.Id, Guid.NewGuid() });
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<Dictionary<Guid, int>>())!;
        }
        Assert.Equal(1, (await Counts())[task.Id]);
        var wrongOrg = await client.PostAsJsonAsync($"/api/discussions/{Guid.NewGuid()}/tasks/counts", new[] { task.Id });
        Assert.Equal(HttpStatusCode.NotFound, wrongOrg.StatusCode);
        var wrongType = await client.PostAsJsonAsync(root + "/assets/counts", new[] { task.Id });
        wrongType.EnsureSuccessStatusCode();
        Assert.Empty((await wrongType.Content.ReadFromJsonAsync<Dictionary<Guid, int>>())!);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync(root + "/tasks/counts", new Guid[201])).StatusCode);
        var like = $"{url}/{comment}/like?liked=true";
        Act(outsider);
        Assert.Empty(await Counts());
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync(url, new { body = "no" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PutAsync(like, null)).StatusCode);
        Act(reporter);
        var inbox = await client.GetFromJsonAsync<JsonElement[]>(root + "/inbox");
        var notice = Assert.Single(inbox!).GetProperty("notices")[0].GetProperty("id").GetGuid();
        var account = await client.GetFromJsonAsync<JsonElement>("/api/discussions/inbox");
        Assert.Equal(org.Id, account.GetProperty("items")[0].GetProperty("organizationId").GetGuid());
        (await client.PutAsync(like, null)).EnsureSuccessStatusCode();
        (await client.PutAsync(like, null)).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync(url, new { body = "yes" })).EnsureSuccessStatusCode();
        thread = await client.GetFromJsonAsync<JsonElement>(url);
        Assert.Equal(2, Assert.Single(await Counts()).Value);
        Assert.Equal(2, thread.GetProperty("comments").GetArrayLength());
        Assert.Equal(1, thread.GetProperty("comments")[0].GetProperty("likes").GetArrayLength());
        (await client.PutAsJsonAsync(url + "/read", new[] { notice })).EnsureSuccessStatusCode();
        Assert.Empty((await client.GetFromJsonAsync<JsonElement[]>(root + "/inbox"))!);
        Assert.Equal(0, (await client.GetFromJsonAsync<JsonElement>("/api/discussions/inbox")).GetProperty("items").GetArrayLength());
        Assert.Empty((await db.Tasks.IgnoreQueryFilters().SingleAsync()).Description);
    }

    [Fact]
    public async Task LocationsMoveOnlyAssetsFromTheSelectedOrganization()
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User { Email = "places@test.local", DisplayName = "Places", PasswordHash = [1], PasswordSalt = [1] };
        var org = new Organization { Name = "HQ" };
        var other = new Organization { Name = "Other" };
        var local = new Asset { OrganizationId = org.Id, Name = "PC", Location = "Old" };
        var foreign = new Asset { OrganizationId = other.Id, Name = "Laptop" };
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        db.AddRange(user, org, other, local, foreign,
            new UserOrganization { UserId = user.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        await db.SaveChangesAsync();
        var token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
            .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var url = $"/api/assets/locations?organizationId={org.Id}";
        (await client.GetAsync($"/api/assets/locations?organizationId={other.Id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        var created = await client.PostAsJsonAsync(url, new CreateAssetLocationDto("101", null));
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var room = (await client.GetFromJsonAsync<AssetLocationDto[]>(url))!.Single();
        (await client.PatchAsJsonAsync(url, new MoveAssetsDto([local.Id, foreign.Id], room.Id))).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PatchAsJsonAsync(url, new MoveAssetsDto([local.Id], room.Id))).StatusCode.Should().Be(HttpStatusCode.NoContent);
        await db.Entry(local).ReloadAsync();
        local.Location.Should().Be("101");
        local.OriginalLocation.Should().Be("Old");
        var item = $"/api/assets/locations/{room.Id}?organizationId={org.Id}";
        (await client.PutAsJsonAsync(item, new RenameLocationDto("102"))).StatusCode.Should().Be(HttpStatusCode.NoContent);
        await db.Entry(local).ReloadAsync();
        local.Location.Should().Be("102");
        (await client.DeleteAsync(item)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.PatchAsJsonAsync(url, new MoveAssetsDto([local.Id], null))).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.DeleteAsync(item)).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task StocktakeRejectsForeignAndVirtualAssetsAndPreservesClosedResults()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var owner = new User { Email = "count@test.local", DisplayName = "Counter", PasswordHash = [1], PasswordSalt = [1] };
        var org = new Organization { Name = "Office" };
        var other = new Organization { Name = "Elsewhere" };
        var pc = new Asset { OrganizationId = org.Id, Name = "Laptop", Type = AssetType.Laptop };
        var extra = new Asset { OrganizationId = org.Id, Name = "Display", Type = AssetType.Monitor };
        var vm = new Asset { OrganizationId = org.Id, Name = "VM", Type = AssetType.VirtualMachine };
        var foreign = new Asset { OrganizationId = other.Id, Name = "Hidden" };
        db.AddRange(owner, org, other, pc, extra, vm, foreign,
            new UserOrganization { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });
        var list = $"/api/stocktakes?organizationId={org.Id}";
        (await client.GetAsync(list)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        var token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
            .CreateToken(owner.Id, owner.Email, owner.SystemRole, owner.SecurityStamp);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        (await client.GetAsync($"/api/stocktakes?organizationId={other.Id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        foreach (var invalid in new[] { vm.Id, foreign.Id, pc.Id })
            (await client.PostAsJsonAsync(list, new StartCount([pc.Id, invalid]))).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var start = await client.PostAsJsonAsync(list, new StartCount([pc.Id]));
        start.StatusCode.Should().Be(HttpStatusCode.OK);
        var id = (await client.GetFromJsonAsync<CountHeader[]>(list))!.Single().Id;
        var sheet = $"/api/stocktakes/{id}?organizationId={org.Id}";
        var denied = await client.PatchAsJsonAsync(sheet, new CountAction(1, "scan", foreign.Id));
        denied.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await denied.Content.ReadAsStringAsync()).Should().NotContain(foreign.Name);
        (await client.PatchAsJsonAsync(sheet, new CountAction(1, "scan", extra.Id))).StatusCode.Should().Be(HttpStatusCode.OK);
        var rows = (await client.GetFromJsonAsync<CountSheet>(sheet))!.Rows;
        rows.Single(r => !r.Expected).AssetId.Should().Be(extra.Id);
        (await client.PatchAsJsonAsync(sheet, new CountAction(2, "undo", extra.Id))).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PatchAsJsonAsync(sheet, new CountAction(3, "close"))).StatusCode.Should().Be(HttpStatusCode.OK);
        var closed = (await client.GetFromJsonAsync<CountSheet>(sheet))!;
        closed.ClosedAt.Should().NotBeNull();
        closed.ClosedEarly.Should().BeTrue();
        closed.Rows.Single().SeenAt.Should().BeNull();
    }

    [Fact]
    public async Task AssetEndpoint_ReturnsStableBoundedPagesWithMetadata()
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User
        {
            Email = "asset-pages@test.local",
            DisplayName = "Asset Pages",
            PasswordHash = [1],
            PasswordSalt = [1]
        };
        var organization = new Organization { Name = "Paged Assets" };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.AddRange(user, organization);
            db.UserOrganizations.Add(new UserOrganization
            {
                UserId = user.Id,
                OrganizationId = organization.Id,
                Role = OrgRole.Owner
            });
            db.Assets.AddRange(Enumerable.Range(1, 205).Select(index => new Asset
            {
                OrganizationId = organization.Id,
                Name = $"Asset {index:D3}",
                Type = AssetType.Server,
                Status = AssetStatus.Online
            }));
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
                .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var legacyResponse = await client.GetAsync($"/api/assets?organizationId={organization.Id}");
        var firstResponse = await client.GetAsync(
            $"/api/assets?organizationId={organization.Id}&page=1&pageSize=200");
        var secondResponse = await client.GetAsync(
            $"/api/assets?organizationId={organization.Id}&page=2&pageSize=200");
        var incompleteResponse = await client.GetAsync(
            $"/api/assets?organizationId={organization.Id}&page=1");
        var oversizedResponse = await client.GetAsync(
            $"/api/assets?organizationId={organization.Id}&page=1&pageSize=201");
        var jsonOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        jsonOptions.Converters.Add(new JsonStringEnumConverter());
        var legacy = await legacyResponse.Content.ReadFromJsonAsync<List<AssetDto>>(jsonOptions);
        var first = await firstResponse.Content.ReadFromJsonAsync<List<AssetDto>>(jsonOptions);
        var second = await secondResponse.Content.ReadFromJsonAsync<List<AssetDto>>(jsonOptions);

        legacyResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        firstResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        secondResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        incompleteResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        oversizedResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        oversizedResponse.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        legacy.Should().HaveCount(205);
        first.Should().HaveCount(200);
        second.Should().HaveCount(5);
        first!.Select(asset => asset.Id).Intersect(second!.Select(asset => asset.Id)).Should().BeEmpty();
        firstResponse.Headers.GetValues("X-Total-Count").Single().Should().Be("205");
        firstResponse.Headers.GetValues("X-Page-Size").Single().Should().Be("200");
        legacyResponse.Headers.GetValues("X-Page-Size").Single().Should().Be("1000");
    }

    [Fact]
    public async Task IssuedToken_IsRejectedAfterSecurityStampChanges()
    {
        using var factory = new SecurityWebApplicationFactory();
        var user = new User
        {
            Email = "pipeline@test.local",
            DisplayName = "Pipeline User",
            PasswordHash = [1],
            PasswordSalt = [1]
        };
        string token;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.Users.Add(user);
            await db.SaveChangesAsync();
            token = scope.ServiceProvider.GetRequiredService<IJwtTokenService>()
                .CreateToken(user.Id, user.Email, user.SystemRole, user.SecurityStamp);
        }

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        (await client.GetAsync("/api/auth/me")).StatusCode.Should().Be(HttpStatusCode.OK);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var storedUser = await db.Users.FindAsync(user.Id);
            storedUser!.SecurityStamp = Guid.NewGuid();
            await db.SaveChangesAsync();
        }

        var rejected = await client.GetAsync("/api/auth/me");
        rejected.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        rejected.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
    }

    [Fact]
    public async Task LoginRateLimit_ReturnsProblemDetailsAndSecurityHeaders()
    {
        using var factory = new SecurityWebApplicationFactory();
        using (var scope = factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreatedAsync();

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost")
        });

        HttpResponseMessage? response = null;
        for (var attempt = 0; attempt < 11; attempt++)
            response = await client.PostAsJsonAsync("/api/auth/login", new { email = "missing@test.local", password = "wrong" });

        response!.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
        response.Headers.GetValues("X-Correlation-ID").Single().Should().NotBeNullOrWhiteSpace();
        response.Headers.GetValues("X-Content-Type-Options").Single().Should().Be("nosniff");
        response.Headers.GetValues("X-Frame-Options").Single().Should().Be("DENY");
        response.Headers.GetValues("Referrer-Policy").Single().Should().Be("no-referrer");
        response.Headers.GetValues("Content-Security-Policy").Single().Should().Contain("frame-ancestors 'none'");
    }
}
