using FluentAssertions;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Application.DataTransfer;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace HexoraIT.Tests.Integration;

public sealed class PostgreSqlArchiveFactAttribute : FactAttribute
{
    public PostgreSqlArchiveFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("HEXORA_ARCHIVE_TEST_POSTGRES")))
            Skip = "Set HEXORA_ARCHIVE_TEST_POSTGRES to an administrative connection; a separate disposable test database is created.";
    }
}

// This concurrency scenario uses both process-wide archive slots.
[Collection("Organization archive")]
public sealed class PostgreSqlArchiveTests
{
    [PostgreSqlArchiveFact]
    public async Task ConcurrentImportsAndOrdinaryWritesCannotOverwriteOrMergeDocumentation()
    {
        var admin = Environment.GetEnvironmentVariable("HEXORA_ARCHIVE_TEST_POSTGRES")!;
        var name = "hexora_archive_test_" + Guid.NewGuid().ToString("N");
        await using var connection = new NpgsqlConnection(admin);
        await connection.OpenAsync();
        // Only this randomly generated database is created and dropped; existing databases are never touched.
        await using (var command = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", connection)) await command.ExecuteNonQueryAsync();
        try
        {
            var builder = new NpgsqlConnectionStringBuilder(admin) { Database = name, Pooling = false };
            var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(builder.ConnectionString).Options;
            var provider = new FakeCurrentUserIdProvider();
            var protection = new EphemeralDataProtectionProvider();
            var cipher = new FakePasswordCipher(); var storage = new FakeFileStorage(); var hasher = new Pbkdf2PasswordHasher();
            const string password = "Archive concurrency test password!";
            var (hash, salt) = hasher.Hash(password);
            var user = new User { Email = "concurrency@test.local", PasswordHash = hash, PasswordSalt = salt };
            provider.UserId = user.Id;
            var source = new Organization { Name = "Source" };
            var target = new Organization { Name = "Target" };
            var raced = new Organization { Name = "Raced" };
            await using var setup = new AppDbContext(options, provider);
            await setup.Database.EnsureCreatedAsync();
            var asset = new Asset { OrganizationId = source.Id, Name = "Printer" };
            var path = await storage.SaveAsync(new MemoryStream("Guide"u8.ToArray()), "guide.txt", "text/plain");
            var router = new Asset { OrganizationId = source.Id, Name = "Router" };
            setup.Contracts.Add(new Contract { OrganizationId = source.Id, Name = "example.test", ServiceVersion = 2,
                StartDate = new(2025, 1, 1), EndDate = new(2027, 1, 1), Currency = "PLN", Value = 130,
                Service = new("Domain", "Yearly", AssetId: asset.Id),
                Renewals = [new(DateTime.UtcNow, new(2026, 1, 1), new(2027, 1, 1), 120, 130, "PLN", "PLN")] });
            setup.AddRange(router, new AssetRelation { OrganizationId = source.Id, SourceId = asset.Id, TargetId = router.Id, Kind = "connectsThrough" });
            setup.AddRange(asset, new StoredFile { OrganizationId = source.Id, Name = "guide.txt", Size = 5,
                MimeType = "text/plain", BlobPath = path, AssetIds = [asset.Id] });
            setup.AddRange(user, source, target, raced, new Contact { OrganizationId = source.Id, Name = "Archive contact" });
            setup.AddRange(new[] { source, target, raced }.Select(org => new UserOrganization { OrganizationId = org.Id, UserId = user.Id, Role = OrgRole.Owner }));
            await setup.SaveChangesAsync();
            OrganizationArchiveService Service(AppDbContext db) => new(db, new DbCurrentUserContext(db, provider), hasher, cipher, storage,
                protection, new SecurityAuditLogger(NullLoggerFactory.Instance, new HttpContextAccessor()), NullLogger<OrganizationArchiveService>.Instance);
            var ledger = new InventoryService(setup, new DbCurrentUserContext(setup, provider));
            (await ledger.SaveAsync(source.Id, null, new("IT/001", "Printer", null, 123.45m, 1, [new("Room", "B")], [asset.Id]), default)).StatusCode.Should().Be(200);
            var knowledge = new KnowledgeService(setup, new HexoraITApi.Domain.AppMapper(), new DbCurrentUserContext(setup, provider));
            var guide = (HexoraITApi.Domain.Dtos.KnowledgeArticleDto)(await knowledge.CreateAsync(source.Id,
                new("Manual", "", "Check", [], [asset.Id], new("IT", 30, null, [new("Check", "IT")], "Created")))).Value!;
            (await knowledge.CommandAsync(guide.Id, new("start", guide.ChangeToken), default)).StatusCode.Should().Be(204);
            var rack = new Asset { OrganizationId = source.Id, Type = AssetType.Rack, RackUnits = 24, Name = "Rack A" };
            setup.Add(rack);
            await setup.SaveChangesAsync();
            var assets = new AssetService(setup, new HexoraITApi.Domain.AppMapper(), new DbCurrentUserContext(setup, provider));
            (await assets.AddRelationAsync(rack.Id, new(router.Id, "rackMount", 2, 1, "both"))).StatusCode.Should().Be(201);
            (await assets.AddRelationAsync(rack.Id, new(asset.Id, "rackMount", 2, 1, "front"))).StatusCode.Should().Be(409);
            var internalPanel = new RackPanel(Guid.NewGuid(), "PP-1", 1, 1, [new("Room 101", true)]);
            (await assets.HardwareAsync(rack.Id, new(0, false, [], [internalPanel]), default)).StatusCode.Should().Be(204);
            var exported = await Service(setup).ExportAsync(source.Id, new(password, true, ArchiveTestZip.Password));
            exported.StatusCode.Should().Be(200, "{0}", exported.Value);
            await using var content = ((ArchiveDownload)exported.Value!).Content;
            using var buffer = new MemoryStream(); await content.CopyToAsync(buffer);
            var bytes = buffer.ToArray();
            await content.DisposeAsync();
            IFormFile Upload() => new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "archive.zip");
            await using var first = new AppDbContext(options, provider);
            await using var second = new AppDbContext(options, provider);
            var firstService = Service(first); var secondService = Service(second);
            var review1 = (ArchivePreview)(await firstService.PreviewAsync(target.Id, Upload(), archivePassword: ArchiveTestZip.Password)).Value!;
            var review2 = (ArchivePreview)(await secondService.PreviewAsync(target.Id, Upload(), archivePassword: ArchiveTestZip.Password)).Value!;
            var results = await Task.WhenAll(
                firstService.ImportAsync(target.Id, Upload(), new(password, review1.ReviewToken, target.Name, true, ArchiveTestZip.Password)),
                secondService.ImportAsync(target.Id, Upload(), new(password, review2.ReviewToken, target.Name, true, ArchiveTestZip.Password)));
            results.Select(r => r.StatusCode).Should().BeEquivalentTo([200, 409]);
            (await setup.Contacts.CountAsync(c => c.OrganizationId == target.Id)).Should().Be(1);

            var imported = await setup.Assets.SingleAsync(a => a.OrganizationId == target.Id && a.Name == "Printer");
            var service = await setup.Contracts.SingleAsync(c => c.OrganizationId == target.Id && c.Service != null);
            service.Service!.AssetId.Should().Be(imported.Id);
            service.Renewals.Single().OldCost.Should().Be(120);
            var inventory = new AssetService(setup, new HexoraITApi.Domain.AppMapper(), new DbCurrentUserContext(setup, provider));
            var importedDevices = (List<AssetDto>)(await inventory.GetAllAsync(target.Id, null)).Value!;
            var importedPanel = importedDevices.Single(a => a.Type == AssetType.Rack).Panels!.Single();
            importedPanel.Ports.Should().Equal(new DevicePort("Room 101", true));
            imported.Criticality = AssetCriticality.High;
            await setup.SaveChangesAsync();
            var history = (await inventory.GetHistoryAsync(imported.Id, 1)).Value.Should().BeOfType<HexoraITApi.Domain.Dtos.AssetHistoryPage>().Subject;
            history.Items.SelectMany(item => item.Changes).Should().Contain(c => c.Field == "Criticality" && c.NewValue == "High");
            (await inventory.UpdateAsync(imported.Id, new(imported.Name, imported.Type, imported.Status, "", "", "10.1.1.1", [], "", null))).StatusCode.Should().Be(204);
            var row = await setup.InventoryEntries.SingleAsync(e => e.OrganizationId == target.Id);
            row.Revisions.Single().AssetIds.Should().Equal(imported.Id);
            row.AssetIds.Should().Equal(imported.Id);
            var manual = await setup.KnowledgeArticles.SingleAsync(a => a.OrganizationId == target.Id);
            manual.RequiresReview.Should().BeTrue();
            (await setup.Set<KnowledgeRecord>().CountAsync(r => r.ArticleId == manual.Id)).Should().Be(2);
            var placement = await setup.AssetRelations.SingleAsync(r => r.OrganizationId == target.Id && r.Kind == "rackMount");
            placement.FirstUnit.Should().Be(2);
            var relation = await setup.AssetRelations.SingleAsync(r => r.OrganizationId == target.Id && r.Kind == "connectsThrough");
            relation.SourceId.Should().Be(imported.Id);
            relation.TargetId.Should().Be((await setup.Assets.SingleAsync(a => a.OrganizationId == target.Id && a.Name == "Router")).Id);
            await VerifyLaptopMoveAsync(setup, inventory, ledger, target.Id);
            var browser = new FileExplorerService(setup, new HexoraITApi.Domain.AppMapper(), new DbCurrentUserContext(setup, provider),
                storage, NullLogger<FileExplorerService>.Instance);
            var page = await browser.GetFilesAsync(target.Id, null, null, assetId: imported.Id);
            page.Value.Should().BeOfType<List<HexoraITApi.Domain.Dtos.StoredFileDto>>().Subject.Single().AssetIds.Should().Equal(imported.Id);

            // A regular service write does not know about archive locks. It must still prevent an import from merging data.
            var review3 = (ArchivePreview)(await firstService.PreviewAsync(raced.Id, Upload(), archivePassword: ArchiveTestZip.Password)).Value!;
            await using var writer = new AppDbContext(options, provider);
            await using var transaction = await writer.Database.BeginTransactionAsync();
            writer.Contacts.Add(new Contact { OrganizationId = raced.Id, Name = "Ordinary write" });
            await writer.SaveChangesAsync();
            var import = firstService.ImportAsync(raced.Id, Upload(), new(password, review3.ReviewToken, raced.Name, true, ArchiveTestZip.Password));
            await Task.Delay(200);
            import.IsCompleted.Should().BeFalse("the import must wait for the ordinary database writer");
            await transaction.CommitAsync();
            (await import).StatusCode.Should().Be(409);
            (await setup.Contacts.SingleAsync(c => c.OrganizationId == raced.Id)).Name.Should().Be("Ordinary write");
            (await setup.Contacts.CountAsync(c => c.OrganizationId == source.Id)).Should().Be(1);
        }
        finally
        {
            await using var cleanup = new NpgsqlCommand($"DROP DATABASE \"{name}\" WITH (FORCE)", connection);
            await cleanup.ExecuteNonQueryAsync();
        }
    }

    private static async Task VerifyLaptopMoveAsync(AppDbContext db, AssetService assets, InventoryService ledger, Guid org)
    {
        var site = (AssetLocationDto)(await assets.CreateLocationAsync(org, new("HQ", null), default)).Value!;
        var room = (AssetLocationDto)(await assets.CreateLocationAsync(org, new("Office", site.Id), default)).Value!;
        var devices = new[] { "Laptop A", "Laptop B" }.Select(name => new Asset
        {
            Name = name, OrganizationId = org, Type = AssetType.Laptop, Location = "Old",
            Specifications = [new("RAM", "32 GB")]
        }).ToArray();
        db.AddRange(devices);
        await db.SaveChangesAsync();
        var ids = devices.Select(a => a.Id).ToList();
        (await ledger.SaveAsync(org, null, new("IT/002", "Laptops", null, 2500m, 2, [], ids), default)).StatusCode.Should().Be(200);
        var counts = new StocktakeService(db, new DbCurrentUserContext(db, new FakeCurrentUserIdProvider
            { UserId = (await db.UserOrganizations.SingleAsync(m => m.OrganizationId == org)).UserId }));
        var sheet = (CountSheet)(await counts.StartAsync(org, new(ids.ToArray()), default)).Value!;
        (await counts.StartAsync(org, new(ids.ToArray()), default)).StatusCode.Should().Be(409);
        var scan = new CountAction(1, "scan", ids[0], room.Id);
        var seen = (CountSheet)(await counts.ChangeAsync(org, sheet.Id, scan, default)).Value!;
        seen.Rows.Count(r => r.SeenAt != null).Should().Be(1);
        (await counts.ChangeAsync(org, sheet.Id, scan, default)).StatusCode.Should().Be(409);
        db.ChangeTracker.Clear();
        var repeated = (CountSheet)(await counts.ChangeAsync(org, sheet.Id, scan with { Version = 2 }, default)).Value!;
        repeated.Version.Should().Be(2);
        repeated.Rows.Count(r => r.SeenAt != null).Should().Be(1);
        (await counts.ChangeAsync(org, sheet.Id, new(2, "close"), default)).StatusCode.Should().Be(200);
        (await counts.ChangeAsync(org, sheet.Id, new(3, "undo", ids[0]), default)).StatusCode.Should().Be(409);
        (await assets.MoveAsync(org, new(ids.ToArray(), room.Id), default)).StatusCode.Should().Be(204);
        db.ChangeTracker.Clear();
        (await assets.EditLocationAsync(org, site.Id, "Main", default)).StatusCode.Should().Be(204);
        db.ChangeTracker.Clear();
        var report = (CountSheet)(await counts.GetAsync(org, sheet.Id, default)).Value!;
        report.Rows.Should().HaveCount(2).And.OnlyContain(r => r.Location == "Old");
        report.Rows.Single(r => r.AssetId == ids[0]).Found.Should().Be("HQ › Office");
        var entry = await db.InventoryEntries.SingleAsync(e => e.OrganizationId == org && e.Number == "IT/002");
        entry.AssetIds.Should().BeEquivalentTo(ids);
        entry.UnitValue.Should().Be(2500m);
        foreach (var id in ids)
        {
            var device = (AssetDto)(await assets.GetByIdAsync(id)).Value!;
            device.Location.Should().Be("Main › Office");
            device.Specifications!.Single().Value.Should().Be("32 GB");
            var history = (AssetHistoryPage)(await assets.GetHistoryAsync(id, 1)).Value!;
            history.Items.SelectMany(i => i.Changes).Should().Contain(new AssetFieldChange("Location", "Old", "HQ › Office"));
        }
    }
}
