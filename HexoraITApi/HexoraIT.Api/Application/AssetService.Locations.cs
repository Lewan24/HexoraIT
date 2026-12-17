using System.Text.Json;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed partial class AssetService
{
    private Task<Dictionary<Guid, AssetLocation>> PlacesAsync(Guid org, CancellationToken token) =>
        db.AssetLocations.AsNoTracking().Where(p => p.OrganizationId == org).ToDictionaryAsync(p => p.Id, token);

    public async Task<ApiOperationResult> LocationsAsync(Guid organizationId, CancellationToken token)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "assets")) return new(403);
        var places = await PlacesAsync(organizationId, token);
        var result = new List<AssetLocationDto>();
        foreach (var p in places.Values)
            if (AssetLocation.Path(p.Id, places) is string path)
                result.Add(new(p.Id, p.ParentId, p.Name, path));
        return new(200, result.OrderBy(p => p.Path).ToList());
    }

    public async Task<ApiOperationResult> CreateLocationAsync(Guid organizationId, CreateAssetLocationDto dto, CancellationToken token)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "assets", write: true)) return new(403);
        var places = await PlacesAsync(organizationId, token);
        var place = new AssetLocation { OrganizationId = organizationId, Name = dto.Name.Trim(), ParentId = dto.ParentId };
        if (places.Values.Any(p => p.ParentId == dto.ParentId && p.Name == place.Name)) return new(409);
        places.Add(place.Id, place);
        if (AssetLocation.Path(place.Id, places) is not string path) return new(400);
        db.AssetLocations.Add(place);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" or "23503" })
        {
            return new(409);
        }
        return new(201, new AssetLocationDto(place.Id, place.ParentId, place.Name, path));
    }

    private async Task<string?> ResolveLocationAsync(Guid org, Guid? id, CancellationToken token) =>
        id is Guid key ? AssetLocation.Path(key, await PlacesAsync(org, token)) : "";

    public async Task<ApiOperationResult> EditLocationAsync(Guid organizationId, Guid id, string? name, CancellationToken token)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "assets", write: true)) return new(403);
        var places = await PlacesAsync(organizationId, token);
        var place = await db.AssetLocations.SingleOrDefaultAsync(p => p.Id == id && p.OrganizationId == organizationId, token);
        if (place is null) return new(404);
        places[id] = place;
        // Include hidden dependents in the guard, never return their identities.
        var scoped = db.Assets.IgnoreQueryFilters().Where(a => a.OrganizationId == organizationId);
        if (name is null)
        {
            if (places.Values.Any(p => p.ParentId == id) || await scoped.AnyAsync(a => a.LocationId == id, token))
                return new(409);
            db.AssetLocations.Remove(place);
        }
        else
        {
            name = name.Trim();
            if (place.Name == name) return new(204);
            if (places.Values.Any(p => p.ParentId == place.ParentId && p.Name == name)) return new(409);
            place.Name = name;
            if (AssetLocation.Path(id, places) is null) return new(400);
            var affected = new HashSet<Guid> { id };
            for (var depth = 1; depth < 5; depth++)
                affected.UnionWith(places.Values.Where(p => p.ParentId is Guid parent && affected.Contains(parent)).Select(p => p.Id));
            var assets = await scoped.Where(a => a.LocationId.HasValue && affected.Contains(a.LocationId.Value)).ToListAsync(token);
            var ids = assets.Select(a => a.Id).ToArray();
            if (!(await userContext.GetWritableResourceIdsAsync(organizationId, "assets", ids, token)).SetEquals(ids))
                return new(403);
            foreach (var asset in assets)
                asset.Location = AssetLocation.Path(asset.LocationId!.Value, places)!;
        }
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" or "23503" })
        {
            return new(409);
        }
        return new(204);
    }

    public async Task<ApiOperationResult> MoveAsync(Guid organizationId, MoveAssetsDto dto, CancellationToken token)
    {
        if (dto.AssetIds is not { Length: > 0 and <= 200 } || dto.AssetIds.Distinct().Count() != dto.AssetIds.Length)
            return new(400);
        if (!await userContext.HasPermissionAsync(organizationId, "assets")) return new(403);
        string? path = null;
        if (dto.LocationId is Guid target)
        {
            path = AssetLocation.Path(target, await PlacesAsync(organizationId, token));
            if (path is null) return new(400);
        }
        var assets = await db.Assets.Where(a => a.OrganizationId == organizationId && dto.AssetIds.Contains(a.Id))
            .ToListAsync(token);
        if (assets.Count != dto.AssetIds.Length) return new(404);
        var writable = await userContext.GetWritableResourceIdsAsync(organizationId, "assets", dto.AssetIds, token);
        if (!writable.SetEquals(dto.AssetIds)) return new(403);

        var moved = new HashSet<Guid>();
        var now = DateTime.UtcNow;
        foreach (var asset in assets.Where(a => a.LocationId != dto.LocationId || (path is null && a.Location != "")))
        {
            asset.OriginalLocation ??= asset.Location;
            asset.LocationId = dto.LocationId;
            asset.Location = path ?? "";
            asset.UpdatedAt = now;
            moved.Add(asset.Id);
        }
        if (moved.Count == 0) return new(204);
        await MarkForReviewAsync(organizationId, moved, token);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        return new(204);
    }

    private async Task MarkForReviewAsync(Guid org, HashSet<Guid> ids, CancellationToken token)
    {
        // Include hidden instructions without returning them to the editor.
        var scoped = db.KnowledgeArticles.IgnoreQueryFilters().Where(a => a.OrganizationId == org &&
            a.State != "retired" && !a.RequiresReview);
        if (ids.Count == 1 && db.Database.IsNpgsql())
            scoped = scoped.Where(a => EF.Functions.JsonContains(a.AssetIds, JsonSerializer.Serialize(ids)));
        foreach (var article in (await scoped.ToListAsync(token)).Where(a => a.AssetIds.Any(ids.Contains)))
        {
            article.RequiresReview = true;
            article.ChangeToken = Guid.NewGuid();
        }
    }
}
