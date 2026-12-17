using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace HexoraIT.Tests.Integration;

public sealed class PostgreSqlReminderTests
{
    [PostgreSqlOperationFact]
    public async Task ConcurrentScansSendOnlyOneReminderPerReport()
    {
        var admin = Environment.GetEnvironmentVariable("HEXORA_OPERATIONS_TEST_POSTGRES")!;
        var name = "hexora_reminders_test_" + Guid.NewGuid().ToString("N");
        await using var connection = new NpgsqlConnection(admin);
        await connection.OpenAsync();
        await using (var create = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", connection))
            await create.ExecuteNonQueryAsync();
        try
        {
            var builder = new NpgsqlConnectionStringBuilder(admin) { Database = name, Pooling = false };
            var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(builder.ConnectionString).Options;
            var actor = new FakeCurrentUserIdProvider();
            await using var first = new AppDbContext(options, actor);
            await using var second = new AppDbContext(options, actor);
            await first.Database.MigrateAsync();
            Assert.False(first.Database.HasPendingModelChanges());
            var org = new Organization { Name = "Test" };
            var client = new User { Email = "client@example.test", SystemRole = SystemRole.Client };
            var owner = new User { Email = "owner@example.test" };
            var created = DateTime.UtcNow.AddDays(-3);
            first.AddRange(org, owner, client, new GlobalEmailSettings { Enabled = true },
                new UserOrganization { OrganizationId = org.Id, UserId = owner.Id, Role = OrgRole.Owner },
                new UserOrganization { OrganizationId = org.Id, UserId = client.Id, Role = OrgRole.ReadOnly },
                new WorkTask { OrganizationId = org.Id, Title = "Task", CreatedAt = created, CreatedByUserId = client.Id },
                new Incident { OrganizationId = org.Id, Title = "Incident", CreatedAt = created, CreatedByUserId = client.Id });
            await first.SaveChangesAsync();
            var a = new FakeEmailSender();
            var b = new FakeEmailSender();
            Task Scan(AppDbContext db, FakeEmailSender sender, string key) =>
                ClientReportReminders.SendDueAsync(db, new NotificationService(db, sender), org.Id, key, 2, TimeProvider.System, default);
            foreach (var key in new[] { NotificationRules.TaskReminder, NotificationRules.IncidentReminder })
                await Task.WhenAll(Scan(first, a, key), Scan(second, b, key));
            Assert.Equal(2, a.Messages.Count + b.Messages.Count);
            Assert.Equal(2, await first.NotificationDeliveries.CountAsync());
        }
        finally
        {
            await using var drop = new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)", connection);
            await drop.ExecuteNonQueryAsync();
        }
    }
}
