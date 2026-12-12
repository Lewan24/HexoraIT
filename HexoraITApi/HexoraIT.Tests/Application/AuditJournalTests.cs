using FluentAssertions;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Api.App;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Infrastructure;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;

namespace HexoraIT.Tests.Application;

public sealed class AuditJournalTests
{
    [Fact]
    public async Task ChainVerificationAndRetentionRejectModifiedHistory()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(connection).Options;
        await using var db = new AppDbContext(options, new FakeCurrentUserIdProvider());
        await db.Database.EnsureCreatedAsync();
        var audit = Guid.NewGuid();
        var journal = new AuditJournal(db);
        await journal.AppendAsync(audit, Guid.NewGuid(), null, null, "audit_created", "success", 201, default);
        await journal.AppendAsync(audit, Guid.NewGuid(), null, null, "repository_unlock", "denied", 400, default);
        (await journal.VerifyAsync(audit, default)).Valid.Should().BeTrue();
        await db.AuditActivityEntries.Where(e => e.AuditId == audit && e.Sequence == 1)
            .ExecuteUpdateAsync(set => set.SetProperty(e => e.Outcome, "altered"));
        (await journal.VerifyAsync(audit, default)).Valid.Should().BeFalse();
        await Assert.ThrowsAsync<CryptographicException>(() => journal.RetainSinceAsync(DateTime.UtcNow.AddSeconds(1), default));
        (await db.AuditActivityEntries.CountAsync()).Should().Be(2);
    }

    [Theory]
    [InlineData("=1+1", "\"'=1+1\"")]
    [InlineData("  +formula", "\"'  +formula\"")]
    [InlineData("Name, with \"quotes\"", "\"Name, with \"\"quotes\"\"\"")]
    public void CsvNeutralizesFormulasAndQuotesValues(string value, string expected) =>
        AuditRepositoryEndpoints.CsvCell(value).Should().Be(expected);
}
