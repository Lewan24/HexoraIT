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
    public async Task PhotosAreSharedOnlyWithTheReporterAndReadersOfTheTask()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "Photo test" };
        var staff = new User { Email = "staff@photo.test" };
        var author = new User { Email = "author@photo.test", SystemRole = SystemRole.Client };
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
        var portal = await client.PutAsJsonAsync($"/api/tasks/{id}", add with { Assignee = "Staff", PhotoChanges = null });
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
}
