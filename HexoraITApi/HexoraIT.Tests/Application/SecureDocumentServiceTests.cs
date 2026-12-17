using FluentAssertions;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace HexoraIT.Tests.Application;

public sealed class SecureDocumentServiceTests : IDisposable
{
    private readonly TestFixture _fixture = new();
    private readonly FakeFileStorage _storage = new();

    [Fact]
    public async Task BulkTrashIsAtomicAndAllowsIndividualRecovery()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var a = ((PasswordListDto)(await service.CreateAsync(org.Id, Password("a"))).Value!).Id;
        var b = ((PasswordListDto)(await service.CreateAsync(org.Id, Password("b") with { Name = "Two" })).Value!).Id;
        (await service.TrashManyAsync(org.Id, [a, a])).StatusCode.Should().Be(400);
        (await service.TrashManyAsync(org.Id, [a, Guid.NewGuid()])).StatusCode.Should().Be(404);
        (await _fixture.Db.Passwords.CountAsync()).Should().Be(2);
        (await service.TrashManyAsync(org.Id, [a, b])).StatusCode.Should().Be(204);
        (await _fixture.Db.Passwords.CountAsync()).Should().Be(0);
        (await service.RestoreAsync(a)).StatusCode.Should().Be(200);
        (await _fixture.Db.Passwords.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task PasswordVault_NeverListsSecretAndAuditsReveal()
    {
        var (user, organization) = _fixture.SeedUserWithOrg();
        var audit = new RecordingAudit();
        var service = new PasswordVaultService(_fixture.Db, _fixture.Mapper, _fixture.UserContext, _fixture.Cipher, audit);
        var created = await service.CreateAsync(organization.Id, Password("correct-horse-battery"));
        var item = created.Value.Should().BeOfType<PasswordListDto>().Subject;

        (await service.GetAllAsync(organization.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Should().ContainSingle();
        (await service.RevealAsync(item.Id)).Value.Should().Be("correct-horse-battery");
        audit.SensitiveAccess.Should().Be(("password_revealed", user.Id, item.Id, organization.Id));
    }

    [Fact]
    public async Task PasswordVault_UpdateWithoutPasswordKeepsSecretAndNewPasswordChangesStrength()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var id = (await service.CreateAsync(organization.Id, Password("weak"))).Value.Should().BeOfType<PasswordListDto>().Subject.Id;
        await service.UpdateAsync(id, new("Renamed", "user", null, "Other", [], ""));
        (await service.RevealAsync(id)).Value.Should().Be("weak");
        await service.UpdateAsync(id, new("Renamed", "user", "Str0ng3r-P@ssw0rd!!", "Other", [], ""));
        (await service.GetAllAsync(organization.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Single().Strength.Should().Be(PasswordStrength.Strong);
    }

    [Fact]
    public async Task PasswordImport_RejectsDuplicatesAtomicallyAndReplacesOnlyTheConfirmedVersion()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var existing = (await service.CreateAsync(org.Id, new(" Café ", "old", "old secret", "VPN", ["tag"], "notes")))
            .Value.Should().BeOfType<PasswordListDto>().Subject;
        var import = new ImportPasswordDto("CAFE\u0301", "", " new secret ", "Email", null, null);
        var other = new ImportPasswordDto("Second entry", "login", "another secret", "Email", null, null);

        (await service.ImportAsync(org.Id, [other, import])).StatusCode.Should().Be(StatusCodes.Status409Conflict);
        (await service.ImportAsync(org.Id, [other, other with { Name = "second entry " }])).StatusCode.Should().Be(StatusCodes.Status409Conflict);
        (await service.ImportAsync(org.Id, [other, import with { ReplaceId = existing.Id, ExpectedUpdatedAt = existing.UpdatedAt.AddSeconds(-1) }]))
            .StatusCode.Should().Be(StatusCodes.Status409Conflict);
        (await service.GetAllAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Should().ContainSingle();

        var result = (await service.ImportAsync(org.Id, [other, import with { ReplaceId = existing.Id, ExpectedUpdatedAt = existing.UpdatedAt }]))
            .Value.Should().BeOfType<List<PasswordListDto>>().Subject;
        var replaced = result.Single(entry => entry.Id == existing.Id);
        replaced.Category.Should().Be("VPN");
        replaced.Notes.Should().Be("notes");
        replaced.Tags.Should().Equal("tag");
        replaced.Username.Should().BeEmpty();
        (await service.RevealAsync(replaced.Id)).Value.Should().Be(" new secret ");
        (await service.ImportAsync(org.Id, [other])).StatusCode.Should().Be(StatusCodes.Status409Conflict);
    }

    [Fact]
    public async Task PasswordImport_CanExplicitlyKeepSameTitleAndImportUnderAnEditedTitle()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var existing = new ImportPasswordDto("Certum", "first-account", "first secret", "Other", null, null);
        (await service.ImportAsync(org.Id, [existing])).StatusCode.Should().Be(StatusCodes.Status200OK);
        var second = existing with { Name = "CERTUM ", Username = "second-account", Password = "second secret", ExpectedTitleCount = 1 };
        var third = existing with { Username = "third-account", Password = "third secret", ExpectedTitleCount = 1 };
        var renamed = existing with { Name = "Certum — backup", Username = "backup-account", Password = "backup secret" };

        (await service.ImportAsync(org.Id, [second, third with { ExpectedTitleCount = null }, renamed]))
            .StatusCode.Should().Be(StatusCodes.Status409Conflict);
        var saved = (await service.ImportAsync(org.Id, [second, third, renamed]))
            .Value.Should().BeOfType<List<PasswordListDto>>().Subject;
        saved.Select(item => item.Name).Should().Equal("CERTUM", "Certum", "Certum — backup");
        (await service.RevealAsync(saved[0].Id)).Value.Should().Be("second secret");
        (await service.RevealAsync(saved[1].Id)).Value.Should().Be("third secret");
        (await service.ImportAsync(org.Id, [second, third, renamed])).StatusCode.Should().Be(StatusCodes.Status409Conflict);
        (await service.GetAllAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Should().HaveCount(4);
    }

    [Fact]
    public async Task PasswordImport_RequiresWritePermissionAndScopesTitlesToTheOrganization()
    {
        var (_, first) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var entry = new ImportPasswordDto("Shared title", "login", "fixture secret", "Other", null, null);
        (await service.ImportAsync(first.Id, [entry])).StatusCode.Should().Be(StatusCodes.Status200OK);

        var (_, second) = _fixture.SeedUserWithOrg();
        (await service.ImportAsync(first.Id, [entry])).StatusCode.Should().Be(StatusCodes.Status403Forbidden);
        (await service.ImportAsync(second.Id, [entry])).StatusCode.Should().Be(StatusCodes.Status200OK);

        var (_, readOnly) = _fixture.SeedUserWithOrg(OrgRole.ReadOnly);
        (await service.ImportAsync(readOnly.Id, [entry])).StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    [Fact]
    public async Task PasswordFolders_ReparentEntriesAndChildrenWithoutDeletingSecrets()
    {
        var (owner, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var source = (await service.CreateFolderAsync(org.Id, new("Source", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var child = (await service.CreateFolderAsync(org.Id, new("Nested", source.Id))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var target = (await service.CreateFolderAsync(org.Id, new("Target", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        await service.CreateFolderAsync(org.Id, new("Nested", target.Id));
        var direct = (await service.CreateAsync(org.Id, Password("direct secret") with { FolderId = source.Id })).Value.Should().BeOfType<PasswordListDto>().Subject;
        var nested = (await service.CreateAsync(org.Id, Password("nested secret") with { FolderId = child.Id })).Value.Should().BeOfType<PasswordListDto>().Subject;
        var (_, foreign) = _fixture.SeedUserWithOrg();
        var foreignFolder = (await service.CreateFolderAsync(foreign.Id, new("Foreign", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        _fixture.ActAs(owner.Id);

        (await service.DeleteFolderAsync(org.Id, source.Id, child.Id)).StatusCode.Should().Be(400);
        (await service.DeleteFolderAsync(org.Id, source.Id, foreignFolder.Id)).StatusCode.Should().Be(400);
        (await service.CreateAsync(org.Id, Password("wrong") with { FolderId = foreignFolder.Id })).StatusCode.Should().Be(400);
        (await service.DeleteFolderAsync(org.Id, source.Id, target.Id)).StatusCode.Should().Be(204);
        var folders = (await service.GetFoldersAsync(org.Id)).Value.Should().BeOfType<List<PasswordFolderDto>>().Subject;
        folders.Should().NotContain(folder => folder.Id == source.Id);
        folders.Should().Contain(folder => folder.Id == child.Id && folder.ParentId == target.Id && folder.Name == "Nested (2)");
        (await service.RevealAsync(nested.Id)).Value.Should().Be("nested secret");
        (await service.DeleteFolderAsync(org.Id, target.Id, null)).StatusCode.Should().Be(204);
        var active = (await service.GetAllAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject;
        active.Should().Contain(entry => entry.Id == direct.Id && entry.FolderId == null);
        active.Should().Contain(entry => entry.Id == nested.Id && entry.FolderId == child.Id);
        (await service.RevealAsync(direct.Id)).Value.Should().Be("direct secret");
    }

    [Fact]
    public async Task PasswordVault_MovesFoldersAndPasswordsWithoutChangingTheirContents()
    {
        var (owner, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var source = (await service.CreateFolderAsync(org.Id, new("Source", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var child = (await service.CreateFolderAsync(org.Id, new("Nested", source.Id))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var target = (await service.CreateFolderAsync(org.Id, new("Target", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var conflict = (await service.CreateFolderAsync(org.Id, new("Source", target.Id))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var item = (await service.CreateAsync(org.Id, new("Login", "known-user", "secret", "Other", ["tag"], "note", child.Id)))
            .Value.Should().BeOfType<PasswordListDto>().Subject;
        var (outsider, foreign) = _fixture.SeedUserWithOrg();
        var foreignFolder = (await service.CreateFolderAsync(foreign.Id, new("Foreign", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        (await service.MovePasswordAsync(item.Id, null)).StatusCode.Should().Be(404);
        _fixture.Db.UserOrganizations.Add(new UserOrganization { OrganizationId = org.Id, UserId = outsider.Id, Role = OrgRole.ReadOnly });
        await _fixture.Db.SaveChangesAsync();
        (await service.MovePasswordAsync(item.Id, null)).StatusCode.Should().Be(403);
        (await service.MoveFolderAsync(org.Id, child.Id, null)).StatusCode.Should().Be(403);
        _fixture.ActAs(owner.Id);

        (await service.MovePasswordAsync(item.Id, foreignFolder.Id)).StatusCode.Should().Be(400);
        (await service.MoveFolderAsync(org.Id, source.Id, child.Id)).StatusCode.Should().Be(400);
        (await service.MoveFolderAsync(org.Id, source.Id, foreignFolder.Id)).StatusCode.Should().Be(400);
        (await service.MoveFolderAsync(org.Id, source.Id, target.Id)).StatusCode.Should().Be(409);
        (await service.MoveFolderAsync(org.Id, conflict.Id, child.Id)).StatusCode.Should().Be(200);
        (await service.MoveFolderAsync(org.Id, source.Id, target.Id)).StatusCode.Should().Be(200);
        (await _fixture.Db.PasswordFolders.SingleAsync(folder => folder.Id == child.Id)).ParentId.Should().Be(source.Id);
        (await _fixture.Db.Passwords.SingleAsync(entry => entry.Id == item.Id)).FolderId.Should().Be(child.Id);

        var moved = (await service.MovePasswordAsync(item.Id, null)).Value.Should().BeOfType<PasswordListDto>().Subject;
        moved.FolderId.Should().BeNull();
        moved.Username.Should().Be("known-user");
        moved.Tags.Should().Equal("tag");
        moved.Notes.Should().Be("note");
        (await service.RevealAsync(item.Id)).Value.Should().Be("secret");
        (await service.DeleteAsync(item.Id)).StatusCode.Should().Be(204);
        (await service.MovePasswordAsync(item.Id, child.Id)).StatusCode.Should().Be(404);
    }

    [Fact]
    public async Task PasswordTrash_RequiresPermissionAndExpiresBeforePhysicalPurge()
    {
        var (owner, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var folder = (await service.CreateFolderAsync(org.Id, new("Servers", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var item = (await service.CreateAsync(org.Id, Password("persisted secret") with { FolderId = folder.Id })).Value.Should().BeOfType<PasswordListDto>().Subject;
        var expired = (await service.CreateAsync(org.Id, Password("expired secret"))).Value.Should().BeOfType<PasswordListDto>().Subject;
        (await service.DeleteAsync(item.Id)).StatusCode.Should().Be(204);
        var expiredRow = await _fixture.Db.Passwords.SingleAsync(entry => entry.Id == expired.Id);
        var clock = DateTime.UtcNow;
        expiredRow.DeletedAt = clock.AddDays(-7);
        await _fixture.Db.SaveChangesAsync();

        (await service.GetAllAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Should().BeEmpty();
        (await service.RevealAsync(item.Id)).StatusCode.Should().Be(404);
        (await service.ToggleStarAsync(item.Id)).StatusCode.Should().Be(404);
        (await service.RestoreAsync(expired.Id)).StatusCode.Should().Be(404);
        var trash = (await service.GetTrashAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject;
        trash.Should().ContainSingle(entry => entry.Id == item.Id && entry.DeletedAt != null);

        var (foreign, _) = _fixture.SeedUserWithOrg();
        (await service.GetTrashAsync(org.Id, null)).StatusCode.Should().Be(403);
        (await service.RestoreAsync(item.Id)).StatusCode.Should().Be(404);
        _fixture.Db.UserOrganizations.Add(new UserOrganization { OrganizationId = org.Id, UserId = foreign.Id, Role = OrgRole.ReadOnly });
        await _fixture.Db.SaveChangesAsync();
        (await service.RestoreAsync(item.Id)).StatusCode.Should().Be(403);
        _fixture.ActAs(owner.Id);

        (await PasswordTrashCleanup.PurgeAsync(_fixture.Db, clock, default)).Should().Be(1);
        (await _fixture.Db.Passwords.IgnoreQueryFilters().AnyAsync(entry => entry.Id == expired.Id)).Should().BeFalse();
        var restored = (await service.RestoreAsync(item.Id)).Value.Should().BeOfType<PasswordListDto>().Subject;
        restored.FolderId.Should().Be(folder.Id);
        restored.DeletedAt.Should().BeNull();
        (await service.RevealAsync(item.Id)).Value.Should().Be("persisted secret");
        (await service.GetTrashAsync(org.Id, null)).Value.Should().BeOfType<List<PasswordListDto>>().Subject.Should().BeEmpty();
    }

    [Fact]
    public async Task PasswordImport_CreatesSharedNestedPathsAtomicallyAndScopesDuplicatesToFolders()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Passwords();
        var baseFolder = (await service.CreateFolderAsync(org.Id, new("Import", null))).Value.Should().BeOfType<PasswordFolderDto>().Subject;
        var entry = new ImportPasswordDto("Router", "login", "secret", "Network", null, null, FolderId: baseFolder.Id, FolderPath: ["Company", "Network"]);

        (await service.ImportAsync(org.Id, [entry, entry])).StatusCode.Should().Be(409);
        (await _fixture.Db.PasswordFolders.CountAsync()).Should().Be(1);
        var result = (await service.ImportAsync(org.Id, [entry, entry with { FolderPath = ["company", "Other"] }]))
            .Value.Should().BeOfType<List<PasswordListDto>>().Subject;
        result.Select(item => item.FolderId).Distinct().Should().HaveCount(2);
        var folders = (await service.GetFoldersAsync(org.Id)).Value.Should().BeOfType<List<PasswordFolderDto>>().Subject;
        var common = folders.Should().ContainSingle(folder => folder.ParentId == baseFolder.Id && folder.Name == "Company").Subject;
        folders.Where(folder => folder.ParentId == common.Id).Should().HaveCount(2);
        (await service.ImportAsync(org.Id, [entry with { FolderPath = ["company", "network"] }])).StatusCode.Should().Be(409);
        (await service.ImportAsync(org.Id, [entry with { ReplaceId = result[1].Id, ExpectedUpdatedAt = result[1].UpdatedAt }])).StatusCode.Should().Be(409);
        (await service.ImportAsync(org.Id, [entry with { Name = "Unique", FolderPath = ["COMPANY", "network"] }])).StatusCode.Should().Be(200);
        (await _fixture.Db.PasswordFolders.CountAsync()).Should().Be(4);
    }

    [Fact]
    public async Task ScheduledRenewalKeepsOverduePeriodUntilConfirmed()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var api = Contracts();
        var start = new DateOnly(2024, 1, 31);
        var input = Contract(start) with { StartDate = start, Service = new("Hosting", "Monthly", Scheduled: true) };
        var created = (ContractDto)(await api.CreateAsync(org.Id, input)).Value!;
        created.EndDate.Should().Be(new DateOnly(2024, 2, 29));
        var edit = new UpdateContractDto(input.Name, input.Vendor, input.Category, start, default, 125,
            "PLN", true, "", created.Service, ConfirmRenewal: true, PaidOn: created.EndDate);
        (await api.UpdateAsync(created.Id, edit)).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        var saved = (ContractDto)(await api.GetByIdAsync(created.Id)).Value!;
        saved.EndDate.Should().Be(new DateOnly(2024, 3, 31));
        saved.Service!.RenewalDate.Should().Be(saved.EndDate);
        saved.Renewals!.Single().PaidOn.Should().Be(created.EndDate);
        (await api.UpdateAsync(created.Id, edit)).StatusCode.Should().Be(409);
    }

    [Fact]
    public async Task ExternalServiceRequiresExplicitRenewalAndRejectsStaleOrForeignLinks()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var api = Contracts();
        var end = DateOnly.FromDateTime(DateTime.UtcNow).AddMonths(1);
        var service = new ExternalService("Domain", "Yearly", end.AddDays(-20), end.AddDays(-5), "Registrar", "ns.example.test");
        var input = Contract(end) with { Service = service, AutoRenew = true };
        (await api.CreateAsync(org.Id, input with { Service = service with { PasswordId = Guid.NewGuid() } })).StatusCode.Should().Be(400);
        var created = (ContractDto)(await api.CreateAsync(org.Id, input)).Value!;
        created.Renewals.Should().BeEmpty();
        var next = end.AddYears(1);
        var edit = new UpdateContractDto(input.Name, input.Vendor, input.Category, input.StartDate, next, 130, "PLN",
            true, "", service with { NoticeDate = next.AddDays(-20), RenewalDate = next.AddDays(-5) }, true);
        (await api.UpdateAsync(created.Id, edit)).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        (await api.UpdateAsync(created.Id, edit)).StatusCode.Should().Be(409);
        var saved = ((List<ContractDto>)(await api.GetAllAsync(org.Id, null)).Value!).Single();
        saved.Service!.Registrar.Should().Be("Registrar");
        saved.EndDate.Should().Be(next);
        var record = saved.Renewals!.Single();
        record.OldEnd.Should().Be(end);
        record.OldCost.Should().Be(100);
        record.NewCost.Should().Be(130);
        record.NewCurrency.Should().Be("PLN");
    }

    [Fact]
    public async Task ContractService_PreservesCrudStatusStarAndDocumentContract()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Contracts();
        var created = await service.CreateAsync(organization.Id, Contract(DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10))));
        var item = created.Value.Should().BeOfType<ContractDto>().Subject;
        item.Status.Should().Be(ContractStatus.Expiring);
        (await service.ToggleStarAsync(item.Id)).Value.Should().BeOfType<ContractStarredDto>().Subject.Starred.Should().BeTrue();

        await using var content = new MemoryStream("%PDF-1.7\ndocument"u8.ToArray());
        var upload = await service.UploadDocumentAsync(item.Id, File(content, "contract.pdf", "application/pdf"));
        upload.Value.Should().BeOfType<ContractDto>().Subject.Document!.Name.Should().Be("contract.pdf");
        (await service.GetAllAsync(organization.Id, null)).Value.Should().BeOfType<List<ContractDto>>().Subject.Single().Document!.Name.Should().Be("contract.pdf");
        var download = (await service.DownloadDocumentAsync(item.Id)).Value.Should().BeOfType<DocumentDownload>().Subject;
        download.ContentType.Should().Be("application/pdf");
        download.FileName.Should().Be("contract.pdf");
        (await service.DeleteAsync(item.Id)).StatusCode.Should().Be(StatusCodes.Status204NoContent);
    }

    [Fact]
    public async Task ContractService_RejectsMismatchedDocumentContentWithoutMetadataWrite()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Contracts();
        var id = (await service.CreateAsync(organization.Id, Contract(DateOnly.FromDateTime(DateTime.UtcNow.AddYears(1))))).Value.Should().BeOfType<ContractDto>().Subject.Id;
        await using var content = new MemoryStream("not a pdf"u8.ToArray());

        (await service.UploadDocumentAsync(id, File(content, "contract.pdf", "application/pdf"))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        (await _fixture.Db.Contracts.FindAsync(id))!.DocumentBlobPath.Should().BeNull();
    }

    [Fact]
    public async Task WarrantyService_RejectsForeignAssetAndInvalidIdentifier()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var other = new Organization { Name = "Other" };
        var asset = new Asset { OrganizationId = other.Id, Name = "Foreign" };
        _fixture.Db.AddRange(other, asset); await _fixture.Db.SaveChangesAsync();
        var service = Warranties();

        (await service.CreateAsync(organization.Id, Warranty("invalid", null))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        (await service.CreateAsync(organization.Id, Warranty(Guid.NewGuid().ToString(), asset.Id))).StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        _fixture.Db.WarrantyItems.Should().BeEmpty();
    }

    [Fact]
    public async Task WarrantyService_PreservesCrudAndDocumentContract()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Warranties();
        var created = await service.CreateAsync(organization.Id, Warranty(Guid.NewGuid().ToString(), null));
        var item = created.Value.Should().BeOfType<WarrantyItemDto>().Subject;
        await using var content = new MemoryStream("%PDF-1.7\ndocument"u8.ToArray());
        (await service.UploadDocumentAsync(item.Id, File(content, "warranty.pdf", "application/pdf"))).StatusCode.Should().Be(StatusCodes.Status200OK);
        (await service.GetAllAsync(organization.Id, null)).Value.Should().BeOfType<List<WarrantyItemDto>>().Subject.Single().Document!.Name.Should().Be("warranty.pdf");
        (await service.DownloadDocumentAsync(item.Id)).Value.Should().BeOfType<DocumentDownload>().Subject.FileName.Should().Be("warranty.pdf");
        (await service.DeleteAsync(item.Id)).StatusCode.Should().Be(StatusCodes.Status204NoContent);
    }

    public void Dispose() => _fixture.Dispose();
    private PasswordVaultService Passwords() => new(_fixture.Db, _fixture.Mapper, _fixture.UserContext, _fixture.Cipher, new RecordingAudit());
    private ContractService Contracts() => new(_fixture.Db, _fixture.Mapper, _fixture.UserContext, _storage, NullLogger<ContractService>.Instance);
    private WarrantyService Warranties() => new(_fixture.Db, _fixture.Mapper, _fixture.UserContext, _storage, NullLogger<WarrantyService>.Instance);
    private static CreatePasswordDto Password(string secret) => new("Entry", "user", secret, "Other", [], "");
    private static CreateContractDto Contract(DateOnly end) => new("Contract", "Vendor", ContractCategory.Software, DateOnly.FromDateTime(DateTime.UtcNow), end, 100, "USD", false, "");
    private static CreateWarrantyItemDto Warranty(string id, Guid? assetId) => new(id, "Warranty", "Vendor", "SN", DateOnly.FromDateTime(DateTime.UtcNow), DateOnly.FromDateTime(DateTime.UtcNow.AddYears(1)), WarrantyType.Standard, "", "", "", "", assetId, false);
    private static FormFile File(Stream content, string name, string type) => new(content, 0, content.Length, "file", name) { Headers = new HeaderDictionary(), ContentType = type };

    private sealed class RecordingAudit : ISecurityAuditLogger
    {
        public (string Action, Guid UserId, Guid ResourceId, Guid OrganizationId)? SensitiveAccess { get; private set; }
        public void AuthenticationSucceeded(Guid userId) { }
        public void AccountChanged(string action, Guid actorUserId, Guid targetUserId) { }
        public void RequestRejected(int statusCode, string method, string path, Guid? userId, string traceId, string? remoteAddress) { }
        public void SensitiveResourceAccessed(string action, Guid userId, Guid resourceId, Guid organizationId) => SensitiveAccess = (action, userId, resourceId, organizationId);
    }
}
