using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using System.Text.Json;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.Extensions.Configuration;

namespace HexoraIT.Tests.Application;

public class NotificationPolicyTests
{
    [Fact]
    public async Task PortalReportGoesToDistinctCaretakersAndRespectsOverrides()
    {
        using var f = new TestFixture();
        var (owner, org) = f.SeedUserWithOrg();
        var sender = new FakeEmailSender();
        var notifications = new NotificationService(f.Db, sender);
        f.Db.GlobalEmailSettings.Add(new() { Enabled = true });
        User Add(string email, Guid? caretaker = null)
        {
            var user = new User { Email = email, SystemRole = caretaker == null ? SystemRole.User : SystemRole.Client };
            f.Db.UserOrganizations.Add(new() { OrganizationId = org.Id, User = user,
                SupportCardJson = caretaker == null ? null : JsonSerializer.Serialize(new SupportCardDto(caretaker.Value, "IT", email, "123456789")) });
            return user;
        }
        var a = Add("a@test.local");
        var b = Add("b@test.local");
        var client = Add("client@test.local", a.Id);
        Add("other@test.local", b.Id);
        Add("duplicate@test.local", b.Id);
        Add("unassigned@test.local");
        var blocked = Add("disabled@test.local");
        blocked.IsBlocked = true;
        Add("extra@test.local", blocked.Id);
        f.Db.NotificationPolicies.Add(new() { TemplatesJson = """{"client_task_created":{"Subject":"{organization} - {subject}","Body":"{message}"}}""" });
        await f.Db.SaveChangesAsync();
        f.ActAs(client.Id);
        var portal = new ClientReportService(f.Db, f.UserContext, notifications);
        var dto = new CreateClientReportDto("Printer", "No paper", default);
        Assert.Equal(200, (await portal.CreateAsync(org.Id, dto)).StatusCode);
        Assert.Equal(new[] { a.Email, b.Email }, sender.Messages.Select(x => x.Recipient).Order());
        Assert.All(sender.Messages, m => { Assert.StartsWith(org.Name, m.Subject); Assert.Contains("Printer", m.Body); });
        var incident = new ClientIncidentInput("Network", "Offline", IncidentSeverity.High, [], DateTimeOffset.UtcNow);
        Assert.Equal(200, (await portal.SaveIncidentAsync(org.Id, null, incident, default)).StatusCode);
        Assert.Equal(owner.Email, sender.Messages.Last().Recipient);
        Assert.Contains("Network", sender.Messages.Last().Body);
        f.Db.OrganizationNotificationSettings.Add(new() { OrganizationId = org.Id, OverridesJson = """{"client_task_created":"off","incident_created":"off"}""" });
        await f.Db.SaveChangesAsync();
        await portal.CreateAsync(org.Id, dto);
        await portal.SaveIncidentAsync(org.Id, null, incident, default);
        Assert.Equal(3, sender.Messages.Count);
    }

    [Fact]
    public async Task SecurityEventsAreServerOnlyAndGoToActiveSystemAdmins()
    {
        using var f = new TestFixture();
        var (owner, _) = f.SeedUserWithOrg();
        var sender = new FakeEmailSender();
        f.Db.GlobalEmailSettings.Add(new() { Enabled = true });
        f.Db.Users.AddRange(new User { Email = "admin@example.test", SystemRole = SystemRole.Admin },
            new User { Email = "disabled@example.test", SystemRole = SystemRole.Admin, IsBlocked = true });
        await f.Db.SaveChangesAsync();
        Assert.Null(SecurityAlerts.Select(new() { EventType = "security_probe_detected", Source = "client" }));
        foreach (var item in new AuditEvent[]
        {
            new() { EventType = "authentication_failed", Account = owner.Email, ClientIp = "192.0.2.1" },
            new() { EventType = "ip_ban", Signal = "192.0.2.2 2027-01-01" },
            new() { EventType = "security_probe_detected", Signal = "ip_auto_banned", ClientIp = "192.0.2.3" },
            new() { EventType = "security_probe_detected", ClientIp = "192.0.2.4" }
        }) await SecurityAlerts.DeliverAsync(f.Db, sender, SecurityAlerts.Select(item)!, default);
        Assert.Equal(4, sender.Messages.Count);
        Assert.All(sender.Messages, m => Assert.Equal("admin@example.test", m.Recipient));
        Assert.Contains(owner.Email, sender.Messages[0].Body);
        for (var i = 0; i < 4; i++) Assert.Contains($"192.0.2.{i+1}", sender.Messages[i].Body);
        Assert.False(NotificationRules.ValidRule("ip_banned", "admins", false));
        Assert.False(NotificationRules.ValidTemplate("task_due", new("x\r\nBcc: other", "123")));
        Assert.False(NotificationRules.ValidTemplate("task_due", new("x", "{password}")));
        Assert.Equal("{ip}ok", NotificationRules.Render(new(), "task_due", "{ip}\nok", "x", "org").Subject.Split("] ")[1]);
    }

    [Fact]
    public async Task RetentionUsesSavedValuesAndNeverDeletesRules()
    {
        using var f = new TestFixture();
        var config = new ConfigurationBuilder().Build();
        f.Db.IpRules.Add(new() { Address = "192.0.2.5" });
        f.Db.AuditEvents.AddRange(new AuditEvent { OccurredAt = DateTime.UtcNow.AddDays(-40) }, new AuditEvent());
        await f.Db.SaveChangesAsync();
        await AuditRetentionService.PurgeAsync(f.Db, config, default);
        Assert.Equal(2, f.Db.AuditEvents.Count());
        f.Db.AuditSettings.Add(new() { LogDays = 30, InventoryDays = 7 });
        await f.Db.SaveChangesAsync();
        await AuditRetentionService.PurgeAsync(f.Db, config, default);
        Assert.Single(f.Db.AuditEvents);
        Assert.Single(f.Db.IpRules);
    }

    [Fact]
    public async Task DeadlineScanUsesOrganizationWindowAndRetriesUntilDelivered()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var sender = new FakeEmailSender { Succeeds = false };
        var due = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(3);
        f.Db.GlobalEmailSettings.Add(new() { Enabled = true });
        f.Db.NotificationPolicies.Add(new() { ExpiryWarningDays = 1,
            RulesJson = """{"task_due":"owners","article_review":"owners","plan_due":"owners"}""" });
        f.Db.AddRange(
            new License { OrganizationId = org.Id, Name = "Subscription", ExpiryDate = due },
            new License { OrganizationId = org.Id, Name = "Permanent", Type = LicenseType.Perpetual, ExpiryDate = due },
            new Contract { OrganizationId = org.Id, Name = "Service", EndDate = due },
            new WarrantyItem { OrganizationId = org.Id, Name = "Device", WarrantyEndDate = due },
            new WorkTask { OrganizationId = org.Id, Title = "Task", DueDate = due },
            new WorkTask { OrganizationId = org.Id, Title = "Completed", Status = WorkTaskStatus.Done, DueDate = due },
            new Plan { OrganizationId = org.Id, Title = "Plan", TargetDate = due },
            new KnowledgeArticle { OrganizationId = org.Id, Title = "Review", NextReview = due });
        await f.Db.SaveChangesAsync();
        using var provider = new ServiceCollection().AddSingleton(f.Db)
            .AddSingleton<INotificationService>(new NotificationService(f.Db, sender)).BuildServiceProvider();
        var scan = new ExpiryNotificationService(provider.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<ExpiryNotificationService>.Instance);
        await scan.ScanAsync(default);
        Assert.Empty(sender.Messages);
        f.Db.OrganizationNotificationSettings.Add(new() { OrganizationId = org.Id, OverridesJson = "{}", ExpiryWarningDays = 7 });
        await f.Db.SaveChangesAsync();
        await scan.ScanAsync(default);
        Assert.Empty(f.Db.NotificationDeliveries);
        Assert.Equal(6, sender.Messages.Count);
        sender.Messages.Clear();
        sender.Succeeds = true;
        await scan.ScanAsync(default);
        await scan.ScanAsync(default);
        Assert.Equal(6, sender.Messages.Count);
        Assert.Equal(6, f.Db.NotificationDeliveries.Count());
    }
}
