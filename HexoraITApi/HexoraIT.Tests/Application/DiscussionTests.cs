using System.Text.Json;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraIT.Tests.Application;

public class DiscussionTests
{
    [Fact]
    public async Task AssetPermissionsOverrideModuleReadAndAreCheckedAgainBeforeMail()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var role = new OrganizationRole { OrganizationId = org.Id, Name = "Support" };
        var staff = new User { Email = "staff@test.local", DisplayName = "Marek" };
        var asset = new Asset { OrganizationId = org.Id, Name = "Router" };
        var rule = new RolePermission { Role = role, Resource = "assets", ResourceId = asset.Id };
        f.Db.AddRange(asset, role, rule, new RolePermission { Role = role, Resource = "assets", CanRead = true },
            new UserOrganization { OrganizationId = org.Id, User = staff, CustomRole = role });
        await f.Db.SaveChangesAsync();
        var readers = Discussions.Readers(f.Db, org.Id, "assets", asset.Id, new("", ""));
        Assert.False(await readers.AnyAsync(r => r.Id == staff.Id));
        rule.CanRead = true;
        await f.Db.SaveChangesAsync();
        var person = await readers.SingleAsync(r => r.Id == staff.Id);
        asset.Notes = $"@{person.Handle} check";
        await f.Db.SaveChangesAsync();
        asset.Name = "Router A";
        rule.CanRead = false;
        await f.Db.SaveChangesAsync();
        Assert.Single(await f.Db.MentionNotices.ToListAsync());
        var sender = new FakeEmailSender();
        await MentionMailService.DeliverAsync(f.Db, sender, default);
        Assert.Empty(sender.Messages);
    }

    [Fact]
    public async Task ReporterAndReadOnlyMemberCanParticipate_OnlyNewMentionsSend()
    {
        using var f = new TestFixture();
        var (owner, org) = f.SeedUserWithOrg();
        var client = new User { SystemRole = SystemRole.Client, Email = "client@test.local", DisplayName = "Jan Kowalski" };
        var staff = new User { Email = "staff@test.local", DisplayName = "Marek" };
        var other = new User { SystemRole = SystemRole.Client, Email = "other@test.local" };
        foreach (var u in new[] { staff, client, other })
            f.Db.UserOrganizations.Add(new() { User = u, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        var task = new WorkTask { OrganizationId = org.Id, Title = "Test", CreatedByUserId = client.Id };
        f.Db.ClientPermissions.AddRange(new ClientPermission { OrganizationId = org.Id, UserId = other.Id, Resource = "tasks", CanRead = true },
            new ClientPermission { OrganizationId = org.Id, UserId = other.Id, Resource = "tasks", ResourceId = task.Id });
        f.Db.Tasks.Add(task);
        await f.Db.SaveChangesAsync();
        var target = await Discussions.Find(f.Db, org.Id, "tasks", task.Id, default);
        Assert.NotNull(target);
        var readers = Discussions.Readers(f.Db, org.Id, "tasks", task.Id, target);
        Assert.True(await readers.AnyAsync(r => r.Id == client.Id));
        var all = await readers.ToListAsync();
        Assert.Equal(3, all.Count);
        Assert.DoesNotContain(all, r => r.Id == other.Id);
        var tag = "@" + all.Single(r => r.Id == staff.Id).Handle;
        task.Description = tag;
        await f.Db.SaveChangesAsync();
        task.Description += " check";
        await f.Db.SaveChangesAsync();
        var sender = new FakeEmailSender();
        await MentionMailService.DeliverAsync(f.Db, sender, default);
        await MentionMailService.DeliverAsync(f.Db, sender, default);
        Assert.Equal(staff.Email, Assert.Single(sender.Messages).Recipient);
        task.Description += " " + tag;
        await f.Db.SaveChangesAsync();
        Assert.Equal(2, await f.Db.MentionNotices.CountAsync());
        staff.IsBlocked = true;
        await f.Db.SaveChangesAsync();
        await MentionMailService.DeliverAsync(f.Db, sender, default);
        Assert.Single(sender.Messages);
        Assert.False(await readers.AnyAsync(r => r.Id == staff.Id));
        Assert.False(await Discussions.Readers(f.Db, Guid.NewGuid(), "tasks", task.Id, target).AnyAsync());
    }

    [Theory]
    [InlineData("off", 0)]
    [InlineData("reporter", 1)]
    public async Task IncidentClosureUsesOrganizationPreference(string rule, int expected)
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var client = new User { Email = "client@test.local", SystemRole = SystemRole.Client };
        var incident = new Incident { Title = "Printer", OrganizationId = org.Id, CreatedByUserId = client.Id };
        f.Db.AddRange(client, incident, new UserOrganization { OrganizationId = org.Id, User = client },
            new GlobalEmailSettings { Enabled = true }, new OrganizationNotificationSettings { OrganizationId = org.Id,
                OverridesJson = JsonSerializer.Serialize(new { client_incident_closed = rule }) });
        await f.Db.SaveChangesAsync();
        var sender = new FakeEmailSender();
        var service = new IncidentService(f.Db, f.Mapper, f.UserContext, new NotificationService(f.Db, sender));
        var input = new HexoraITApi.Domain.Dtos.UpdateIncidentDto("Printer", IncidentSeverity.High, IncidentStatus.Closed,
            "Test", "Internal resolution", [], DateTime.UtcNow, DateTime.UtcNow, []);
        Assert.Equal(204, (await service.UpdateAsync(incident.Id, input)).StatusCode);
        await service.UpdateAsync(incident.Id, input);
        Assert.Equal(expected, sender.Messages.Count);
        Assert.All(sender.Messages, mail =>
        {
            Assert.Equal(client.Email, mail.Recipient);
            Assert.DoesNotContain("Internal resolution", mail.Body);
        });
    }

    [Fact]
    public async Task SelectedAdminsAndReporterAreIndependent()
    {
        using var f = new TestFixture();
        var (owner, org) = f.SeedUserWithOrg();
        owner.SystemRole = SystemRole.Admin;
        var admin = new User { Email = "admin@test.local", SystemRole = SystemRole.Admin };
        var client = new User { Email = "client@test.local", SystemRole = SystemRole.Client };
        f.Db.Users.Add(admin);
        f.Db.UserOrganizations.Add(new() { OrganizationId = org.Id, User = client });
        f.Db.GlobalEmailSettings.Add(new() { Enabled = true });
        f.Db.NotificationPolicies.Add(new() { RulesJson = JsonSerializer.Serialize(new { ip_banned = $"selected:{admin.Id}" }) });
        var task = new WorkTask { OrganizationId = org.Id, CreatedByUserId = client.Id };
        f.Db.Tasks.Add(task);
        await f.Db.SaveChangesAsync();
        var sender = new FakeEmailSender();
        await SecurityAlerts.DeliverAsync(f.Db, sender, new("ip_banned", "localhost", null, DateTime.UtcNow, "Test", ""), default);
        Assert.Equal(admin.Email, Assert.Single(sender.Messages).Recipient);
        var service = new WorkTaskService(f.Db, f.Mapper, f.UserContext, new NotificationService(f.Db, sender));
        await service.UpdateStatusAsync(task.Id, new(WorkTaskStatus.Done));
        await service.UpdateStatusAsync(task.Id, new(WorkTaskStatus.Done));
        Assert.Equal(client.Email, Assert.Single(sender.Messages.Skip(1)).Recipient);
        Assert.False(NotificationRules.ValidRule("ip_banned", "selected:", true));
        Assert.False(NotificationRules.ValidRule("ip_banned", $"selected:{admin.Id}", false));
        Assert.False(NotificationRules.ValidRule("client_task_closed", "team", false));
    }
}
