using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraIT.Tests.Application;

public class InventoryTests
{
    [Fact]
    public async Task NumbersLinksAndRevisionsAreScopedAndVersioned()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var asset = new Asset { OrganizationId = org.Id };
        var other = new Organization { Name = "Other" };
        var foreign = new Asset { OrganizationId = other.Id };
        f.Db.AddRange(asset, foreign, other);
        await f.Db.SaveChangesAsync();
        var ledger = new InventoryService(f.Db, f.UserContext);
        var input = new InventoryInput("IT/01", "Laptops", new DateOnly(2026, 1, 1), 1999.99m, 2, [new("Room", "A")], [asset.Id]);
        var id = Assert.IsType<Guid>((await ledger.SaveAsync(org.Id, null, input, default)).Value);
        Assert.Equal(409, (await ledger.SaveAsync(org.Id, null, input with { Number = "it/01 ", AssetIds = [] }, default)).StatusCode);
        Assert.Equal(409, (await ledger.SaveAsync(org.Id, null, input with { Number = "IT/02" }, default)).StatusCode);
        Assert.Equal(400, (await ledger.SaveAsync(org.Id, null, input with { Number = "IT/02", AssetIds = [foreign.Id] }, default)).StatusCode);
        Assert.Equal(400, (await ledger.SaveAsync(org.Id, null, input with { Quantity = 0 }, default)).StatusCode);
        Assert.Equal(409, (await ledger.DeleteAsync(id, 1, default)).StatusCode);
        Assert.Equal(409, (await new AssetService(f.Db, f.Mapper, f.UserContext).DeleteAsync(asset.Id)).StatusCode);
        Assert.Equal(200, (await ledger.SaveAsync(org.Id, id, input with { Version = 1, Fields = [new("Room", "B")] }, default)).StatusCode);
        Assert.Equal(409, (await ledger.SaveAsync(org.Id, id, input with { Version = 1 }, default)).StatusCode);
        f.Db.ChangeTracker.Clear();
        var rows = Assert.IsType<List<InventoryRevision>>((await ledger.HistoryAsync(id, 1, default)).Value);
        Assert.Equal("B", rows.First().Fields.Single().Value);
        Assert.Equal("A", rows.Last().Fields.Single().Value);
        var list = Assert.IsType<List<InventoryDto>>((await ledger.ListAsync(org.Id, null, default)).Value);
        Assert.Equal(asset.Id, list.Single().AssetIds.Single());
        var member = await f.Db.UserOrganizations.SingleAsync();
        member.Role = OrgRole.ReadOnly;
        await f.Db.SaveChangesAsync();
        Assert.Equal(403, (await ledger.DeleteAsync(id, 2, default)).StatusCode);
        f.ActAs(Guid.NewGuid());
        Assert.Equal(404, (await ledger.HistoryAsync(id, 1, default)).StatusCode);
    }
}
