using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

internal static class AssetLinks
{
    // Only use with detached DTOs. Filter the entire page with one permission-scoped query.
    internal static async Task FilterAsync(AppDbContext db, IEnumerable<List<Guid>> links, CancellationToken token)
    {
        var lists = links.ToArray();
        var ids = lists.SelectMany(list => list).Distinct().ToArray();
        if (ids.Length == 0) return;
        var visible = await db.Assets.Where(a => ids.Contains(a.Id)).Select(a => a.Id).ToHashSetAsync(token);
        foreach (var list in lists) list.RemoveAll(id => !visible.Contains(id));
    }

    internal static async Task<bool> SetAsync(AppDbContext db, IAssetLinks item, List<Guid>? requested, CancellationToken token)
    {
        if (requested is null) return true; // Older clients omit the field.
        if (requested.Count > 1000 || requested.Distinct().Count() != requested.Count) return false;
        var ids = item.AssetIds.Union(requested).ToArray();
        if (ids.Length == 0) return true;
        var visible = await db.Assets.Where(a => a.OrganizationId == item.OrganizationId && ids.Contains(a.Id))
            .Select(a => a.Id).ToHashSetAsync(token);
        if (!visible.IsSupersetOf(requested)) return false;
        // A partial editor cannot remove links to devices outside their scope.
        var merged = item.AssetIds.Where(id => !visible.Contains(id)).Concat(requested).ToList();
        if (merged.Count > 1000) return false;
        item.AssetIds = merged;
        return true;
    }
}
