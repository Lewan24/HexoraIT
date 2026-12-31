using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace HexoraIT.Tests.Application;

public sealed class AssetServiceTests : IDisposable
{
    private readonly TestFixture _fixture = new();

    [Fact]
    public async Task BulkMovePreservesDescriptionsAndRejectsInvalidTargetsAndIncompleteGroups()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var a = new Asset { OrganizationId = org.Id, Name = "A", Location = "Old" };
        _fixture.Db.Assets.Add(a);
        await _fixture.Db.SaveChangesAsync();
        (await service.CreateAsync(org.Id, Asset("A") with { Location = "Old" })).StatusCode.Should().Be(400);
        var b = (AssetDto)(await service.CreateAsync(org.Id, Asset("B"))).Value!;
        var article = new KnowledgeArticle { Title = "Shared", OrganizationId = org.Id, AssetIds = [a.Id, b.Id] };
        _fixture.Db.Add(article);
        await _fixture.Db.SaveChangesAsync();
        var site = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("HQ", null), default)).Value!;
        var room = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("101", site.Id), default)).Value!;
        room.Path.Should().Be("HQ › 101");
        (await service.CreateLocationAsync(org.Id, new("101", site.Id), default)).StatusCode.Should().Be(409);
        (await service.CreateLocationAsync(org.Id, new("X", Guid.NewGuid()), default)).StatusCode.Should().Be(400);
        (await service.MoveAsync(org.Id, new([a.Id, Guid.NewGuid()], room.Id), default)).StatusCode.Should().Be(404);
        (await service.MoveAsync(org.Id, new([a.Id], Guid.NewGuid()), default)).StatusCode.Should().Be(400);
        (await service.MoveAsync(org.Id, new([a.Id, b.Id], room.Id), default)).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        (await _fixture.Db.KnowledgeArticles.SingleAsync()).RequiresReview.Should().BeTrue();
        var devices = await _fixture.Db.Assets.Where(x => x.LocationId == room.Id).ToListAsync();
        devices.Should().HaveCount(2).And.OnlyContain(x => x.Location == room.Path);
        devices.Single(x => x.Id == a.Id).OriginalLocation.Should().Be("Old");
        var history = (AssetHistoryPage)(await service.GetHistoryAsync(a.Id, 1)).Value!;
        history.Items.First().Changes.Should().Contain(new AssetFieldChange("Location", "Old", room.Path));
        (await service.MoveAsync(org.Id, new([a.Id], null), default)).StatusCode.Should().Be(204);
        ((AssetDto)(await service.GetByIdAsync(a.Id)).Value!).Location.Should().BeEmpty();
    }

    [Fact]
    public async Task RenameKeepsChildLinksAndDoesNotTriggerReview()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var site = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("HQ", null), default)).Value!;
        var room = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("IT", site.Id), default)).Value!;
        var request = Asset("PC") with { LocationId = room.Id, Specifications = [new("RAM", "32 GB")] };
        var device = (AssetDto)(await service.CreateAsync(org.Id, request)).Value!;
        device.Specifications!.Single().Value.Should().Be("32 GB");
        (await service.CreateAsync(org.Id, request with { Specifications = [new("RAM", "1"), new("RAM", "2")] })).StatusCode.Should().Be(400);
        _fixture.Db.KnowledgeArticles.Add(new KnowledgeArticle { OrganizationId = org.Id, AssetIds = [device.Id], Title = "PC" });
        await _fixture.Db.SaveChangesAsync();
        (await service.EditLocationAsync(org.Id, site.Id, "Office", default)).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        var saved = (AssetDto)(await service.GetByIdAsync(device.Id)).Value!;
        saved.Location.Should().Be("Office › IT");
        saved.LocationId.Should().Be(room.Id);
        (await _fixture.Db.KnowledgeArticles.SingleAsync()).RequiresReview.Should().BeFalse();
    }

    [Fact]
    public void CyclicLocationsAreInvalid()
    {
        var place = new AssetLocation { Name = "HQ" };
        place.ParentId = place.Id;
        AssetLocation.Path(place.Id, new Dictionary<Guid, AssetLocation> { [place.Id] = place }).Should().BeNull();
    }

    private AssetService Service() => new(_fixture.Db, _fixture.Mapper, _fixture.UserContext);

    [Theory]
    [InlineData(AssetType.VirtualMachine)]
    [InlineData(AssetType.Laptop)]
    [InlineData(AssetType.CashRegister)]
    public async Task HistoryShowsSafeFieldNamesAndLegacyEditsRetainResponsibility(AssetType type)
    {
        var (actor, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var input = Asset("Test") with { Type = type, Owner = "Office", TechnicalOwner = "IT", Criticality = AssetCriticality.High };
        var created = (await service.CreateAsync(org.Id, input)).Value.Should().BeOfType<AssetDto>().Subject;
        created.Type.Should().Be(type);
        var edit = new UpdateAssetDto("Test", type, AssetStatus.Maintenance, "", "Office", "", [], "SECRET_BODY", null);
        (await service.UpdateAsync(created.Id, edit)).StatusCode.Should().Be(204);
        var saved = (await service.GetByIdAsync(created.Id)).Value.Should().BeOfType<AssetDto>().Subject;
        saved.Owner.Should().Be("Office");
        saved.TechnicalOwner.Should().Be("IT");
        saved.Criticality.Should().Be(AssetCriticality.High);
        _fixture.Db.OrganizationActivities.Add(new OrganizationActivity { Resource = "Asset", ResourceId = created.Id,
            OrganizationId = org.Id, ActorId = actor.Id, Action = "expired", OccurredAt = DateTime.UtcNow.AddDays(-10) });
        await _fixture.Db.SaveChangesAsync();
        var history = (await service.GetHistoryAsync(created.Id, 1)).Value.Should().BeOfType<AssetHistoryPage>().Subject;
        history.Items.Select(i => i.Action).Should().Equal("updated", "created");
        history.Items.First().ChangedFields.Should().BeEquivalentTo("Status", "Notes");
        history.Items.First().ActorName.Should().Be(actor.DisplayName);
        System.Text.Json.JsonSerializer.Serialize(history).Should().NotContain("SECRET_BODY");
        (await service.GetHistoryAsync(created.Id, 0)).StatusCode.Should().Be(400);
        (await service.GetHistoryAsync(Guid.NewGuid(), 1)).StatusCode.Should().Be(404);
    }

    [Fact]
    public async Task HistoryKeepsEachMoveAndSeparatesRenamesFromEdits()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var first = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("A", null), default)).Value!;
        var second = (AssetLocationDto)(await service.CreateLocationAsync(org.Id, new("B", null), default)).Value!;
        var device = (AssetDto)(await service.CreateAsync(org.Id, Asset("PC") with { LocationId = first.Id })).Value!;
        device.Location.Should().Be("A");
        var edit = new UpdateAssetDto("Laptop", device.Type, device.Status, "B", "", "", ["IT"], "PRIVATE", "123", LocationId: second.Id);
        (await service.UpdateAsync(device.Id, edit)).StatusCode.Should().Be(204);
        (await service.UpdateAsync(device.Id, edit with { Location = "", LocationId = null, Serial = null })).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        var history = (AssetHistoryPage)(await service.GetHistoryAsync(device.Id, 1)).Value!;
        var changes = history.Items.SelectMany(i => i.Changes).ToList();
        changes.Should().Contain(new AssetFieldChange("Location", "A", "B"));
        changes.Should().Contain(new AssetFieldChange("Location", "B", ""));
        changes.Should().Contain(new AssetFieldChange("Tags", "", "IT"));
        changes.Should().Contain(new AssetFieldChange("Serial", "123", null));
        history.Items.Single(i => i.Action == "renamed").Changes.Should().Equal(new AssetFieldChange("Name", "PC", "Laptop"));
        changes.Should().NotContain(c => c.Field == "Notes");
        _fixture.Db.OrganizationActivities.ToList().Should().NotContain(a => a.AssetChangesJson != null && a.AssetChangesJson.Contains("PRIVATE"));
    }

    [Fact]
    public async Task RackSetOrderAndRj45InterfacesRoundTripInAssetList()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var rack = (AssetDto)(await service.CreateAsync(org.Id, Asset("Rack") with
            { Type = AssetType.Rack, RackUnits = 12, RackSet = " Room A ", RackPosition = 3 })).Value!;
        rack.RackSet.Should().Be("Room A");
        rack.RackPosition.Should().Be(3);
        var edit = new UpdateAssetDto("Rack", AssetType.Rack, rack.Status, "", "IT", "", [], "", null,
            RackUnits: 12, RackSet: "Room A", RackPosition: 2);
        (await service.UpdateAsync(rack.Id, edit)).StatusCode.Should().Be(204);
        var pc = (AssetDto)(await service.CreateAsync(org.Id, Asset("PC") with
            { Type = AssetType.Workstation, Ports = [new("Room 4", false), new("", false)] })).Value!;
        _fixture.Db.ChangeTracker.Clear();
        var all = (List<AssetDto>)(await service.GetAllAsync(org.Id, null)).Value!;
        all.Single(a => a.Id == rack.Id).RackPosition.Should().Be(2);
        all.Single(a => a.Id == pc.Id).Ports.Should().HaveCount(2);
        (await service.HardwareAsync(pc.Id, new(0, false, [], [], true), default)).StatusCode.Should().Be(204);
        ((AssetDto)(await service.GetByIdAsync(pc.Id)).Value!).Ports.Should().BeEmpty();
    }

    [Fact]
    public async Task RackMountsShareOneSetOfUnitsAndProtectPortDescriptions()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var service = Service();
        var rack = (AssetDto)(await service.CreateAsync(org.Id, Asset("Rack") with { Type = AssetType.Rack, RackUnits = 12 })).Value!;
        rack.RackUnits.Should().Be(12);
        var a = (AssetDto)(await service.CreateAsync(org.Id, Asset("A"))).Value!;
        var b = (AssetDto)(await service.CreateAsync(org.Id, Asset("B"))).Value!;
        var c = (AssetDto)(await service.CreateAsync(org.Id, Asset("C"))).Value!;
        (await service.AddRelationAsync(rack.Id, new(a.Id, "rackMount", 2, 3, "front"))).StatusCode.Should().Be(201);
        (await service.AddRelationAsync(rack.Id, new(b.Id, "rackMount", 4, 1, "both"))).StatusCode.Should().Be(409);
        (await service.AddRelationAsync(rack.Id, new(b.Id, "rackMount", 4, 1, "rear"))).StatusCode.Should().Be(409);
        (await service.AddRelationAsync(rack.Id, new(b.Id, "rackMount", 5, 1))).StatusCode.Should().Be(201);
        var panel = new RackPanel(Guid.NewGuid(), "PP-1", 1, 1, [new("Room 101", true), new("Room 102", false)]);
        (await service.HardwareAsync(rack.Id, new(0, false, [], [panel]), default)).StatusCode.Should().Be(204);
        (await service.HardwareAsync(rack.Id, new(1, false, [], [panel with { FirstUnit = 5 }]), default)).StatusCode.Should().Be(409);
        (await service.HardwareAsync(rack.Id, new(1, false, [], [panel with { Ports = [panel.Ports[0]] }]), default)).StatusCode.Should().Be(409);
        (await service.HardwareAsync(rack.Id, new(1, false, [], [], true), default)).StatusCode.Should().Be(204);
        var sw = (AssetDto)(await service.CreateAsync(org.Id, Asset("Switch") with { Type = AssetType.Switch, ManagedSwitch = true })).Value!;
        sw.Ports.Should().HaveCount(24);
        (await service.HardwareAsync(sw.Id, new(0, false, [new("Room 7", true)], [], true), default)).StatusCode.Should().Be(204);
        _fixture.Db.ChangeTracker.Clear();
        ((AssetDto)(await service.GetByIdAsync(sw.Id)).Value!).Ports!.Single().Description.Should().Be("Room 7");
        (await service.AddRelationAsync(rack.Id, new(c.Id, "rackMount", 12, 2, "front"))).StatusCode.Should().Be(400);
        (await service.GetRelationsAsync(rack.Id)).Value.Should().BeOfType<List<AssetRelationDto>>().Subject.Should().HaveCount(2);
    }

    [Fact]
    public async Task DirectedRelationAppearsAtBothEndsAndBlocksDeletionUntilDetached()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var source = new Asset { OrganizationId = org.Id, Name = "VM" };
        var target = new Asset { OrganizationId = org.Id, Name = "Host" };
        var other = new Organization { Name = "Other" };
        var foreign = new Asset { OrganizationId = other.Id, Name = "Host" };
        _fixture.Db.AddRange(source, target, foreign, other);
        await _fixture.Db.SaveChangesAsync();
        var service = Service();
        (await service.AddRelationAsync(source.Id, new(source.Id, "runsOn"))).StatusCode.Should().Be(400);
        (await service.AddRelationAsync(source.Id, new(foreign.Id, "runsOn"))).StatusCode.Should().Be(400);
        (await service.AddRelationAsync(source.Id, new(target.Id, "invalid"))).StatusCode.Should().Be(400);
        var created = await service.AddRelationAsync(source.Id, new(target.Id, "runsOn"));
        var link = created.Value.Should().BeOfType<AssetRelationDto>().Subject;
        (await service.HierarchyAsync(org.Id, default)).Value.Should().BeOfType<List<AssetHierarchyLink>>().Subject
            .Should().Equal(new AssetHierarchyLink(source.Id, target.Id, "runsOn"));
        (await service.AddRelationAsync(source.Id, new(target.Id, "runsOn"))).StatusCode.Should().Be(409);
        target.Name = "Renamed";
        await _fixture.Db.SaveChangesAsync();
        foreach (var id in new[] { source.Id, target.Id })
        {
            (await service.GetRelationsAsync(id)).Value.Should().BeOfType<List<AssetRelationDto>>().Subject.Should().Equal(link);
            (await service.DeleteAsync(id)).StatusCode.Should().Be(409);
        }
        (await service.RemoveRelationAsync(target.Id, link.Id)).StatusCode.Should().Be(404);
        (await service.RemoveRelationAsync(source.Id, link.Id)).StatusCode.Should().Be(204);
        (await service.GetRelationsAsync(target.Id)).Value.Should().BeOfType<List<AssetRelationDto>>().Subject.Should().BeEmpty();
        (await service.DeleteAsync(target.Id)).StatusCode.Should().Be(204);
    }

    [Fact]
    public async Task RelationsRequireReadOnBothDevicesAndWriteOnSource()
    {
        var (_, org) = _fixture.SeedUserWithOrg();
        var writable = new Asset { OrganizationId = org.Id, Name = "Writable" };
        var readOnly = new Asset { OrganizationId = org.Id, Name = "Read only" };
        var hidden = new Asset { OrganizationId = org.Id, Name = "Hidden" };
        var link = new AssetRelation { OrganizationId = org.Id, SourceId = writable.Id, TargetId = hidden.Id, Kind = "runsOn" };
        var role = new OrganizationRole
        {
            OrganizationId = org.Id, Name = "Custom",
            Permissions = [
                new() { Resource = "assets", ResourceId = writable.Id, CanRead = true, CanWrite = true },
                new() { Resource = "assets", ResourceId = readOnly.Id, CanRead = true }
            ]
        };
        _fixture.Db.AddRange(writable, readOnly, hidden, link, role);
        (await _fixture.Db.UserOrganizations.SingleAsync()).CustomRoleId = role.Id;
        await _fixture.Db.SaveChangesAsync();
        var service = Service();
        (await service.MoveAsync(org.Id, new([writable.Id, readOnly.Id], null), default)).StatusCode.Should().Be(403);
        (await service.CreateLocationAsync(org.Id, new("HQ", null), default)).StatusCode.Should().Be(403);
        (await service.HierarchyAsync(org.Id, default)).Value.Should().BeOfType<List<AssetHierarchyLink>>().Subject.Should().BeEmpty();
        (await service.GetRelationsAsync(writable.Id)).Value.Should().BeOfType<List<AssetRelationDto>>().Subject.Should().BeEmpty();
        (await service.GetRelationsAsync(hidden.Id)).StatusCode.Should().Be(404);
        (await service.RemoveRelationAsync(writable.Id, link.Id)).StatusCode.Should().Be(404);
        (await service.AddRelationAsync(writable.Id, new(hidden.Id, "runsOn"))).StatusCode.Should().Be(400);
        (await service.AddRelationAsync(readOnly.Id, new(writable.Id, "runsOn"))).StatusCode.Should().Be(403);
        (await service.AddRelationAsync(writable.Id, new(readOnly.Id, "dependsOn"))).StatusCode.Should().Be(201);
    }

    [Fact]
    public async Task Create_ThenGetAll_ReturnsTheAsset()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Service();
        var dto = Asset("SRV-01", "10.0.0.1");

        var created = await service.CreateAsync(organization.Id, dto);
        var all = await service.GetAllAsync(organization.Id, null);

        created.StatusCode.Should().Be(StatusCodes.Status201Created);
        created.Location.Should().StartWith("/api/assets/");
        all.StatusCode.Should().Be(StatusCodes.Status200OK);
        all.Value.Should().BeOfType<List<AssetDto>>().Subject
            .Should().ContainSingle(asset => asset.Name == "SRV-01");
        all.Pagination.Should().NotBeNull();
        all.Pagination!.TotalCount.Should().Be(1);
    }

    [Fact]
    public async Task Create_WithoutMembership_ReturnsForbidden()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var outsider = new User
        {
            Email = "outsider@test.local",
            DisplayName = "Outsider",
            PasswordHash = [1],
            PasswordSalt = [1]
        };
        _fixture.Db.Users.Add(outsider);
        await _fixture.Db.SaveChangesAsync();
        _fixture.ActAs(outsider.Id);

        var result = await Service().CreateAsync(organization.Id, Asset("SRV-02", "10.0.0.2"));

        result.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    [Fact]
    public async Task GetAll_OnlyReturnsAssetsFromCallersOrganization()
    {
        var (_, organizationA) = _fixture.SeedUserWithOrg();
        var organizationB = new Organization { Name = "Org B", Color = "#111", Initials = "OB" };
        _fixture.Db.Organizations.Add(organizationB);
        _fixture.Db.Assets.Add(new Asset
        {
            OrganizationId = organizationB.Id,
            Name = "OtherOrgAsset",
            Type = AssetType.Server,
            Status = AssetStatus.Online,
            UpdatedAt = DateTime.UtcNow
        });
        await _fixture.Db.SaveChangesAsync();
        var service = Service();
        await service.CreateAsync(organizationA.Id, Asset("MyAsset"));

        var result = await service.GetAllAsync(organizationA.Id, null);

        result.Value.Should().BeOfType<List<AssetDto>>().Subject
            .Should().ContainSingle(asset => asset.Name == "MyAsset");
    }

    [Fact]
    public async Task Update_ChangesFieldsAndTimestamp()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Service();
        var created = (await service.CreateAsync(organization.Id, Asset("SRV-01")))
            .Value.Should().BeOfType<AssetDto>().Subject;

        var result = await service.UpdateAsync(created.Id,
            new UpdateAssetDto("SRV-01-renamed", AssetType.Server, AssetStatus.Maintenance,
                "", "", "", [], "", null));
        var fetched = (await service.GetByIdAsync(created.Id)).Value.Should().BeOfType<AssetDto>().Subject;

        result.StatusCode.Should().Be(StatusCodes.Status204NoContent);
        fetched.Name.Should().Be("SRV-01-renamed");
        fetched.Status.Should().Be(AssetStatus.Maintenance);
    }

    [Fact]
    public async Task Delete_RemovesAsset()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Service();
        var created = (await service.CreateAsync(organization.Id, Asset("SRV-01")))
            .Value.Should().BeOfType<AssetDto>().Subject;

        var deleted = await service.DeleteAsync(created.Id);
        var fetched = await service.GetByIdAsync(created.Id);

        deleted.StatusCode.Should().Be(StatusCodes.Status204NoContent);
        fetched.StatusCode.Should().Be(StatusCodes.Status404NotFound);
    }

    [Fact]
    public async Task ToggleStar_FlipsStarredFlag()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Service();
        var created = (await service.CreateAsync(organization.Id, Asset("SRV-01")))
            .Value.Should().BeOfType<AssetDto>().Subject;

        var toggled = await service.ToggleStarAsync(created.Id);
        var fetched = (await service.GetByIdAsync(created.Id)).Value.Should().BeOfType<AssetDto>().Subject;

        toggled.StatusCode.Should().Be(StatusCodes.Status200OK);
        toggled.Value.Should().BeEquivalentTo(new AssetStarredDto(true));
        fetched.Starred.Should().BeTrue();
    }

    [Fact]
    public async Task ReadOnlyMember_CanRead_ButWriteFails()
    {
        var (_, organization) = _fixture.SeedUserWithOrg();
        var service = Service();
        var created = (await service.CreateAsync(organization.Id, Asset("SRV-01")))
            .Value.Should().BeOfType<AssetDto>().Subject;
        var readOnlyUser = new User
        {
            Email = "ro@test.local",
            DisplayName = "RO",
            PasswordHash = [1],
            PasswordSalt = [1]
        };
        _fixture.Db.Users.Add(readOnlyUser);
        _fixture.Db.UserOrganizations.Add(new UserOrganization
        {
            UserId = readOnlyUser.Id,
            OrganizationId = organization.Id,
            Role = OrgRole.ReadOnly
        });
        await _fixture.Db.SaveChangesAsync();
        _fixture.ActAs(readOnlyUser.Id);

        var get = await service.GetByIdAsync(created.Id);
        var update = await service.UpdateAsync(created.Id,
            new UpdateAssetDto("renamed", AssetType.Server, AssetStatus.Online,
                "", "", "", [], "", null));

        get.StatusCode.Should().Be(StatusCodes.Status200OK);
        update.StatusCode.Should().Be(StatusCodes.Status403Forbidden);
    }

    public void Dispose() => _fixture.Dispose();

    private static CreateAssetDto Asset(string name, string ip = "") =>
        new(name, AssetType.Server, AssetStatus.Online, "", "", ip, [], "", null);
}
