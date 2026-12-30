using System.Net;
using System.Text.Json;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HexoraIT.Tests.Integration;

public class TaskPhotoTests
{
    // A 4 x 4 JPEG, independent of OS image libraries.
    private static readonly byte[] Jpeg = Convert.FromBase64String("/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==");

    [Fact]
    public async Task AssetPhotosRespectPermissionsAndReplaceAtomically()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Equipment" };
        var owner = new User { Email = "owner@asset.test" };
        var reader = new User { Email = "reader@asset.test" };
        var outsider = new User { Email = "other@asset.test" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Switch", Type = AssetType.Switch };
        var rack = new Asset { OrganizationId = org.Id, Name = "Rack", Type = AssetType.Rack, RackUnits = 12 };
        db.AddRange(org, owner, reader, outsider, asset, rack);
        db.UserOrganizations.Add(new() { UserId = owner.Id, OrganizationId = org.Id, Role = OrgRole.Owner });
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));
        var path = $"/api/assets/{asset.Id}";
        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter() } };
        var photos = path + "/photos";
        var first = new TaskPhotoChange(Guid.NewGuid(), Jpeg);
        var second = first with { Id = Guid.NewGuid() };
        var remove = first with { Content = null };
        var url = $"{photos}/{first.Id}";
        Login(owner);
        (await client.PutAsJsonAsync(photos, Enumerable.Range(0, 6).Select(_ => first with { Id = Guid.NewGuid() })))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(photos, new[] { first, second })).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<AssetDto>(path, json))!.PhotoIds.Should().Equal(first.Id, second.Id);
        (await client.GetAsync($"/api/assets/{rack.Id}/photos/{first.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        Login(outsider);
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.PutAsJsonAsync(photos, new[] { remove })).StatusCode.Should().BeOneOf(HttpStatusCode.Forbidden, HttpStatusCode.NotFound);
        Login(reader);
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        (await client.PutAsJsonAsync(photos, new[] { remove })).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(owner);
        var replacement = first with { Id = Guid.NewGuid() };
        (await client.PutAsJsonAsync(photos, new[] { remove, replacement with { Content = "invalid"u8.ToArray() } }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        (await client.PutAsJsonAsync(photos, new[] { remove, replacement })).EnsureSuccessStatusCode();
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetByteArrayAsync($"{photos}/{replacement.Id}")).Should().Equal(Jpeg);
        var ports = Enumerable.Repeat(new DevicePort("", false), 48).ToList();
        var input = new HardwareInput(0, true, ports, [], PortsPerRow: 12);
        (await client.PutAsJsonAsync(path + "/hardware", input with { PortsPerRow = 0 })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await client.PutAsJsonAsync(path + "/hardware", input)).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<AssetDto>(path, json))!.PortsPerRow.Should().Be(12);
        var panel = new RackPanel(Guid.NewGuid(), "Panel", 1, 2, ports, 24);
        var rackPath = $"/api/assets/{rack.Id}";
        (await client.PutAsJsonAsync(rackPath + "/hardware", new HardwareInput(0, false, [], [panel]))).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<AssetDto>(rackPath, json))!.Panels!.Single().PortsPerRow.Should().Be(24);
        (await client.DeleteAsync(path)).EnsureSuccessStatusCode();
        (await db.AssetPhotos.AnyAsync(p => p.AssetId == asset.Id)).Should().BeFalse();
    }

    [Fact]
    public async Task PhotosAreSharedOnlyWithTheReporterAndReadersOfTheTask()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Photo test" };
        var staff = new User { Email = "staff@photo.test" };
        var author = new User { Email = "author@photo.test", DisplayName = "Author", SystemRole = SystemRole.Client };
        var stranger = new User { Email = "other@photo.test", SystemRole = SystemRole.Client };
        db.Add(org);
        foreach (var user in new[] { staff, author, stranger })
        {
            db.Add(user);
            db.UserOrganizations.Add(new() { UserId = user.Id, OrganizationId = org.Id, Role = user == staff ? OrgRole.Owner : OrgRole.ReadOnly });
        }
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        Login(author);
        var path = $"/api/organizations/{org.Id}/reports";
        var photo = new TaskPhotoChange(Guid.NewGuid(), Jpeg);
        var report = new CreateClientReportDto("Printer", "No paper", Priority.Low, [photo]);
        var video = photo with { Content = "0000ftypmp42"u8.ToArray() };
        (await client.PostAsJsonAsync(path, report with { PhotoChanges = [video] })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var tooMany = Enumerable.Range(0, 6).Select(_ => photo with { Id = Guid.NewGuid() }).ToList();
        (await client.PostAsJsonAsync(path, report with { PhotoChanges = tooMany })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var created = await client.PostAsJsonAsync(path, report);
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<ClientReportResultDto>())!.Id;
        var url = $"/api/tasks/{id}/photos/{photo.Id}";
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        Login(stranger);
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        Login(staff);
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        var task = await client.GetFromJsonAsync<JsonElement>($"/api/tasks/{id}");
        task.GetProperty("photoIds")[0].GetGuid().Should().Be(photo.Id);
        var add = new CreateWorkTaskDto("Device", "Check", Priority.Low, WorkTaskStatus.Todo, "", new DateOnly(2027,1,1), [], null, PhotoChanges: [photo]);
        var response = await client.PostAsJsonAsync($"/api/tasks?organizationId={org.Id}", add);
        response.EnsureSuccessStatusCode();
        var second = await response.Content.ReadFromJsonAsync<JsonElement>();
        second.GetProperty("photoIds")[0].GetGuid().Should().Be(photo.Id);
        var secondId = second.GetProperty("id").GetGuid();
        var portal = await client.PutAsJsonAsync($"/api/tasks/{id}", add with { PhotoChanges = null });
        portal.EnsureSuccessStatusCode();
        Login(author);
        var remove = photo with { Content = null };
        (await client.PutAsJsonAsync($"{path}/{id}", report with { PhotoChanges = [remove] })).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        Login(staff);
        (await client.PutAsJsonAsync($"/api/tasks/{id}", add with { PhotoChanges = [remove] })).EnsureSuccessStatusCode();
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetByteArrayAsync($"/api/tasks/{secondId}/photos/{photo.Id}")).Should().Equal(Jpeg);
    }

    [Fact]
    public async Task IncidentAccessAndEditLockAreIndependentOfBoardReadGrants()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Photo test" };
        var staff = new User { Email = "staff@photo.test" };
        var author = new User { Email = "author@photo.test", DisplayName = "Author", SystemRole = SystemRole.Client };
        var stranger = new User { Email = "other@photo.test", SystemRole = SystemRole.Client };
        db.Add(org);
        foreach (var user in new[] { staff, author, stranger })
        {
            db.Add(user);
            db.UserOrganizations.Add(new() { UserId = user.Id, OrganizationId = org.Id, Role = user == staff ? OrgRole.Owner : OrgRole.ReadOnly });
        }
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));

        Login(author);
        var path = $"/api/organizations/{org.Id}/reports";
        var photo = new TaskPhotoChange(Guid.NewGuid(), Jpeg);
        path += "/incidents";
        var report = new ClientIncidentInput("VPN", "Offline", IncidentSeverity.High, ["VPN"], DateTimeOffset.UtcNow, [photo]);
        (await client.PostAsJsonAsync(path, report with { OccurredAt = DateTimeOffset.UtcNow.AddDays(1) })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var created = await client.PostAsJsonAsync(path, report);
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<ClientReportResultDto>())!.Id;
        var board = $"/api/incidents/{id}";
        var url = $"{board}/photos/{photo.Id}";
        var portal = $"/api/organizations/{org.Id}/reports/portal?part=reports";
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        (await client.GetAsync(board)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        var edit = report with { Title = "VPN issue", PhotoChanges = null };
        (await client.PutAsJsonAsync($"{path}/{id}", edit)).EnsureSuccessStatusCode();
        (await client.GetFromJsonAsync<JsonElement>(portal)).GetProperty("incidents")[0].GetProperty("canEdit").GetBoolean().Should().BeTrue();
        Login(stranger);
        (await client.GetFromJsonAsync<JsonElement>(portal)).GetProperty("incidents").GetArrayLength().Should().Be(0);
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        db.ClientPermissions.Add(new() { UserId = stranger.Id, OrganizationId = org.Id, Resource = "incidents", ResourceId = id, CanRead = true, CanWrite = true });
        await db.SaveChangesAsync();
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        (await client.PutAsJsonAsync($"{path}/{id}", edit)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        var update = new UpdateIncidentDto("Reviewed", IncidentSeverity.High, IncidentStatus.Open, "Offline", "", ["VPN"], DateTime.UtcNow, null, []);
        (await client.PutAsJsonAsync(board, update)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        Login(staff);
        var item = await client.GetFromJsonAsync<JsonElement>(board);
        item.GetProperty("createdByName").GetString().Should().Be("Author");
        item.GetProperty("photoIds")[0].GetGuid().Should().Be(photo.Id);
        item.GetProperty("title").GetString().Should().Be("VPN issue");
        (await client.PutAsJsonAsync(board, update)).EnsureSuccessStatusCode();
        Login(author);
        (await client.PutAsJsonAsync($"{path}/{id}", edit)).StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await client.GetByteArrayAsync(url)).Should().Equal(Jpeg);
        var mine = (await client.GetFromJsonAsync<JsonElement>(portal)).GetProperty("incidents")[0];
        mine.GetProperty("canEdit").GetBoolean().Should().BeFalse();
        mine.TryGetProperty("resolution", out _).Should().BeFalse();
    }
}
