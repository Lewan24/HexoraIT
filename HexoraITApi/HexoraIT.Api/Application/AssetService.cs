using System.Text.Json;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IAssetService
{
    Task<ApiOperationResult> MoveMountAsync(Guid id, Guid mountId, MountPosition position, CancellationToken token);
    Task<byte[]?> PhotoAsync(Guid id, Guid photoId, CancellationToken token);
    Task<ApiOperationResult> PhotosAsync(Guid id, List<TaskPhotoChange> changes, CancellationToken token);
    Task<ApiOperationResult> PatchCordAsync(Guid id, Guid mountId, PatchCord cord, bool disconnect, CancellationToken token);
    Task<ApiOperationResult> DisconnectPortsAsync(Guid id, DisconnectPortsInput input, CancellationToken token);
    Task<ApiOperationResult> WiringAsync(Guid id, CancellationToken token);
    Task<ApiOperationResult> RouteCableAsync(Guid id, CableRoute input, CancellationToken token);
    Task<ApiOperationResult> WireAsync(Guid id, NetworkCable input, CancellationToken token);
    Task<ApiOperationResult> HardwareAsync(Guid id, HardwareInput input, CancellationToken token);
    Task<ApiOperationResult> LocationsAsync(Guid organizationId, CancellationToken token);
    Task<ApiOperationResult> CreateLocationAsync(Guid organizationId, CreateAssetLocationDto dto, CancellationToken token);
    Task<ApiOperationResult> EditLocationAsync(Guid organizationId, Guid id, string? name, CancellationToken token);
    Task<ApiOperationResult> MoveAsync(Guid organizationId, MoveAssetsDto dto, CancellationToken token);
    Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateAssetDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> UpdateAsync(Guid id, UpdateAssetDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> GetHistoryAsync(Guid id, int page, CancellationToken token = default);
    Task<ApiOperationResult> HierarchyAsync(Guid organizationId, CancellationToken token);
    Task<ApiOperationResult> GetRelationsAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> AddRelationAsync(Guid id, CreateAssetRelationDto dto, CancellationToken token = default);
    Task<ApiOperationResult> RemoveRelationAsync(Guid id, Guid relationId, CancellationToken token = default);
    Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed partial class AssetService(
    AppDbContext db,
    AppMapper mapper,
    ICurrentUserContext userContext,
    INotificationService? notifications = null) : IAssetService
{
    public async Task<ApiOperationResult> GetAllAsync(
        Guid? organizationId,
        PaginationParameters? pagination,
        CancellationToken cancellationToken = default)
    {
        if (!Pagination.TryResolve(pagination, out var window))
            return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");

        if (organizationId is { } organization &&
            !await userContext.HasPermissionAsync(organization, "assets"))
            return new(StatusCodes.Status403Forbidden);

        var query = db.Assets.AsQueryable();
        if (organizationId is { } id) query = query.Where(asset => asset.OrganizationId == id);

        var totalCount = await query.CountAsync(cancellationToken);
        var assets = await mapper.Project(query
            .OrderBy(asset => asset.SortIndex ?? int.MaxValue).ThenBy(asset => asset.Id)
            .Skip(window.Offset)
            .Take(window.PageSize))
            .ToListAsync(cancellationToken);

        return new(
            StatusCodes.Status200OK,
            assets,
            Pagination: new PaginationMetadata(totalCount, window));
    }

    public async Task<byte[]?> PhotoAsync(Guid id, Guid photoId, CancellationToken token)
    {
        var asset = await db.Assets.AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, token);
        if (asset == null || !asset.PhotoIds.Contains(photoId) ||
            !await userContext.HasPermissionAsync(asset.OrganizationId, "assets", false, id)) return null;
        return await db.AssetPhotos.Where(p => p.AssetId == id && p.Id == photoId)
            .Select(p => p.Content).SingleOrDefaultAsync(token);
    }

    public async Task<ApiOperationResult> PhotosAsync(Guid id, List<TaskPhotoChange> changes, CancellationToken token)
    {
        var asset = await db.Assets.FirstOrDefaultAsync(a => a.Id == id, token);
        if (asset == null) return new(404);
        if (!await userContext.HasPermissionAsync(asset.OrganizationId, "assets", true, id)) return new(403);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        await LockAssetAsync(id, token);
        await db.Entry(asset).ReloadAsync(token);
        if (db.Entry(asset).State == EntityState.Detached) return new(404);
        if (changes is not { Count: > 0 } || !TaskPhotos.Apply(db, asset, changes)) return new(400);
        asset.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(token);
        await tx.CommitAsync(token);
        return new(204);
    }

    public async Task<ApiOperationResult> GetByIdAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var asset = await db.Assets.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        return asset is null
            ? new(StatusCodes.Status404NotFound)
            : new(StatusCodes.Status200OK, mapper.ToDto(asset));
    }

    public async Task<ApiOperationResult> CreateAsync(
        Guid organizationId,
        CreateAssetDto dto,
        CancellationToken cancellationToken = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "assets", write: true))
            return new(StatusCodes.Status403Forbidden);

        if (dto.Specifications != null && !InventoryService.ValidFields(dto.Specifications)) return new(400);
        if (!Enum.IsDefined(dto.Status) || !Enum.IsDefined(dto.Type) || dto.Criticality is { } level && !Enum.IsDefined(level))
            return new(StatusCodes.Status400BadRequest);
        var path = await ResolveLocationAsync(organizationId, dto.LocationId, cancellationToken);
        if (path is null || (dto.LocationId is null && !string.IsNullOrEmpty(dto.Location))) return new(400);
        if (dto.Type == AssetType.PatchPanel || dto.Ports != null && !DevicePort.Valid(dto.Ports)) return new(400);
        var asset = mapper.Create(dto);
        asset.RackSet = dto.Type == AssetType.Rack && !string.IsNullOrWhiteSpace(dto.RackSet) ? dto.RackSet.Trim() : null;
        asset.RackPosition = asset.RackSet == null ? null : dto.RackPosition;
        asset.Ports = dto.Type == AssetType.Rack ? [] : dto.Ports ??
            (dto.Type == AssetType.Switch ? Enumerable.Repeat(new DevicePort("", false), 24).ToList() : []);
        asset.PortsPerSection = dto.Type == AssetType.Switch ? dto.PortsPerSection : null;
        asset.PortsPerRow = dto.Type == AssetType.Switch ? dto.PortsPerRow : null;
        asset.ManagedSwitch = dto.Type == AssetType.Switch && dto.ManagedSwitch;
        asset.Specifications = dto.Specifications ?? [];
        asset.Location = path;
        asset.LocationId = dto.LocationId;
        if (dto.LocationId.HasValue) asset.OriginalLocation = "";
        asset.TechnicalOwner = dto.TechnicalOwner?.Trim() ?? "";
        asset.Criticality = dto.Criticality ?? AssetCriticality.Unspecified;
        asset.OrganizationId = organizationId;
        asset.UpdatedAt = DateTime.UtcNow;
        db.Assets.Add(asset);
        await db.SaveChangesAsync(cancellationToken);
        return new(
            StatusCodes.Status201Created,
            mapper.ToDto(asset),
            $"/api/assets/{asset.Id}");
    }

    public async Task<ApiOperationResult> UpdateAsync(
        Guid id,
        UpdateAssetDto dto,
        CancellationToken cancellationToken = default)
    {
        var asset = await db.Assets.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (asset is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(asset.OrganizationId, "assets", write: true, asset.Id))
            return new(StatusCodes.Status403Forbidden);

        if (dto.Specifications != null && !InventoryService.ValidFields(dto.Specifications)) return new(400);
        if (!Enum.IsDefined(dto.Status) || !Enum.IsDefined(dto.Type) || dto.Criticality is { } level && !Enum.IsDefined(level))
            return new(StatusCodes.Status400BadRequest);
        await using var rackEdit = asset.Type == AssetType.Rack || dto.Type == AssetType.Rack || asset.Type != dto.Type
            ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        if (rackEdit != null)
        {
            await LockAssetAsync(id, cancellationToken);
            await db.Entry(asset).ReloadAsync(cancellationToken);
            if (asset.Type != dto.Type && await NetworkCables(id).AnyAsync(cancellationToken)) return new(409);
            if (asset.Type == AssetType.Switch && dto.Type != asset.Type &&
                (await db.AssetRelations.IgnoreQueryFilters().Where(r => r.TargetId == id && r.Kind == "rackMount")
                    .Select(r => r.PatchCords).SingleOrDefaultAsync(cancellationToken)) is { Count: > 0 }) return new(409);
            if (dto.Type is AssetType.VirtualMachine or AssetType.Rack &&
                await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.TargetId == id && r.Kind == "rackMount", cancellationToken)) return new(409);
            var capacity = dto.Type == AssetType.Rack ? dto.RackUnits ?? 0 : 0;
            if (asset.Panels.Any(p => p.FirstUnit + p.Height - 1 > capacity)) return new(409);
            if (await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.SourceId == id && r.Kind == "rackMount" &&
                r.FirstUnit + r.Height - 1 > capacity, cancellationToken)) return new(409);
        }
        if (dto.Type == AssetType.PatchPanel && asset.Type != dto.Type) return new(400);
        if (dto.Type == AssetType.Switch && asset.Type != dto.Type && asset.Ports.Count == 0)
            asset.Ports = Enumerable.Repeat(new DevicePort("", false), 24).ToList();
        var path = asset.LocationId == dto.LocationId && dto.LocationId.HasValue
            ? asset.Location : await ResolveLocationAsync(asset.OrganizationId, dto.LocationId, cancellationToken);
        if (path is null) return new(400);
        if (dto.LocationId is null && !string.IsNullOrEmpty(dto.Location))
        {
            // Keep an untouched legacy description until it is explicitly cleared or mapped.
            if (asset.LocationId.HasValue || dto.Location != asset.Location) return new(400);
            path = asset.Location;
        }
        var moved = asset.LocationId != dto.LocationId || asset.Location != path;
        if (moved) asset.OriginalLocation ??= asset.Location;
        if (asset.Ip != dto.Ip || asset.Name != dto.Name || moved ||
            asset.Type != dto.Type || asset.Serial != dto.Serial || asset.Criticality != (dto.Criticality ?? asset.Criticality))
            await MarkForReviewAsync(asset.OrganizationId, [id], cancellationToken);
        asset.Specifications = dto.Specifications ?? asset.Specifications;
        var previousStatus = asset.Status;
        mapper.Update(dto with { Location = path }, asset);
        asset.RackSet = dto.Type == AssetType.Rack && !string.IsNullOrWhiteSpace(dto.RackSet) ? dto.RackSet.Trim() : null;
        asset.RackPosition = asset.RackSet == null ? null : dto.RackPosition;
        asset.LocationId = dto.LocationId;
        asset.TechnicalOwner = dto.TechnicalOwner?.Trim() ?? asset.TechnicalOwner;
        asset.Criticality = dto.Criticality ?? asset.Criticality;
        asset.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        if (rackEdit != null) await rackEdit.CommitAsync(cancellationToken);
        if (notifications is not null && previousStatus != asset.Status && asset.Status is AssetStatus.Damaged or AssetStatus.Offline)
            await notifications.NotifyAsync(asset.OrganizationId, "asset_unavailable", "Niedostępny zasób",
                $"Zmieniono status zasobu „{asset.Name}”: {previousStatus} → {asset.Status}.", cancellationToken, asset.Id);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> DeleteAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var asset = await db.Assets.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (asset is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(asset.OrganizationId, "assets", write: true, asset.Id))
            return new(StatusCodes.Status403Forbidden);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await InventoryService.LockAsync(db, asset.OrganizationId, cancellationToken);
        await LockAssetAsync(id, cancellationToken);
        if (await NetworkCables(id).AnyAsync(cancellationToken)) return new(409);
        // Check the whole organization without exposing restricted records.
        async Task<bool> HasLinkAsync<T>(DbSet<T> records) where T : BaseEntity, IAssetLinks
        {
            var scoped = records.IgnoreQueryFilters().Where(r => r.OrganizationId == asset.OrganizationId);
            return db.Database.IsNpgsql()
                ? await scoped.AnyAsync(r => EF.Functions.JsonContains(r.AssetIds, $"[\"{id}\"]"), cancellationToken)
                : (await scoped.Select(r => r.AssetIds).ToListAsync(cancellationToken)).Any(ids => ids.Contains(id));
        }
        if (await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.OrganizationId == asset.OrganizationId &&
                (r.SourceId == id || r.TargetId == id), cancellationToken) ||
            await db.WarrantyItems.IgnoreQueryFilters().AnyAsync(w => w.OrganizationId == asset.OrganizationId && w.AssetId == id, cancellationToken) ||
            await db.IPEntries.IgnoreQueryFilters().AnyAsync(ip => ip.AssetId == id && ip.Subnet.OrganizationId == asset.OrganizationId, cancellationToken) ||
            await HasLinkAsync(db.InventoryEntries) || await HasLinkAsync(db.Plans) || await HasLinkAsync(db.Incidents) || await HasLinkAsync(db.Tasks) || await HasLinkAsync(db.KnowledgeArticles) || await HasLinkAsync(db.StoredFiles))
            return new(StatusCodes.Status409Conflict, "Asset is still in use.");
        db.Assets.Remove(asset);
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23503" })
        {
            return new(StatusCodes.Status409Conflict, "Asset is still in use.");
        }
        await transaction.CommitAsync(cancellationToken);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> GetHistoryAsync(Guid id, int page, CancellationToken token = default)
    {
        const int size = 50;
        if (page is < 1 or > int.MaxValue / size) return new(StatusCodes.Status400BadRequest);
        var org = await db.Assets.Where(a => a.Id == id && !a.Organization.IsArchived)
            .Select(a => new { a.OrganizationId, a.Organization.ActivityRetentionDays, a.Organization.HiddenModules })
            .SingleOrDefaultAsync(token);
        if (org is null || org.HiddenModules.Contains("assets")) return new(StatusCodes.Status404NotFound);
        var since = DateTime.UtcNow.AddDays(-org.ActivityRetentionDays);
        var events = db.OrganizationActivities.Where(a => a.OrganizationId == org.OrganizationId &&
                a.Resource == nameof(Asset) && a.ResourceId == id && a.OccurredAt >= since)
            .Select(a => new { a.Id, a.OccurredAt, a.ActorId, a.Action, a.ChangedFields, a.AssetChangesJson, a.PreviousName, a.ResourceName,
                Number = (string?)null, Status = (string?)null });
        if (!org.HiddenModules.Contains("operations") && await userContext.HasPermissionAsync(org.OrganizationId, "operations"))
        {
            // Join through the permission-filtered register. Activity rows themselves have no access filter.
            var operations = from r in db.OperationRecords
                             join a in db.OperationActivities on r.Id equals a.RecordId
                             where r.OrganizationId == org.OrganizationId && a.OrganizationId == org.OrganizationId &&
                                 (r.AssetId == id || r.ResourceLinks.Any(l => l.Resource == "assets" && l.ResourceId == id))
                             select new { a.Id, a.OccurredAt, a.ActorId, Action = a.EventType, ChangedFields = (string?)null,
                                 AssetChangesJson = (string?)null, PreviousName = (string?)null, ResourceName = (string?)null,
                                 Number = (string?)r.Number, Status = (string?)a.ToStatus };
            events = events.Concat(operations);
        }
        var rows = await events.OrderByDescending(a => a.OccurredAt).ThenByDescending(a => a.Id)
            .Skip((page - 1) * size).Take(size + 1).ToListAsync(token);
        var actors = rows.Select(a => a.ActorId).Distinct().ToArray();
        var names = await db.Users.Where(u => actors.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.DisplayName, token);
        var items = rows.Take(size).Select(a => new AssetHistoryItem(a.Id, a.OccurredAt, names.GetValueOrDefault(a.ActorId),
            a.Action, a.ChangedFields?.Split(',', StringSplitOptions.RemoveEmptyEntries) ?? [],
            a.AssetChangesJson is not null ? JsonSerializer.Deserialize<AssetFieldChange[]>(a.AssetChangesJson) ?? []
                : a.Action == "renamed" && a.PreviousName is not null ? [new(nameof(Asset.Name), a.PreviousName, a.ResourceName)] : [],
            a.Number, a.Status)).ToList();
        return new(StatusCodes.Status200OK, new AssetHistoryPage(page, rows.Count > size, since, items));
    }

    public async Task<ApiOperationResult> HierarchyAsync(Guid organizationId, CancellationToken token)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "assets"))
            return new(StatusCodes.Status403Forbidden);

        // The AssetRelation query filter requires read access to both endpoints.
        var links = await db.AssetRelations.Where(r => r.OrganizationId == organizationId &&
                (r.Kind == "rackMount" || r.Kind == "runsOn"))
            .Select(r => new AssetHierarchyLink(r.SourceId, r.TargetId, r.Kind)).ToListAsync(token);
        return new(StatusCodes.Status200OK, links);
    }

    public async Task<ApiOperationResult> GetRelationsAsync(Guid id, CancellationToken token = default)
    {
        if (!await db.Assets.AnyAsync(a => a.Id == id, token)) return new(StatusCodes.Status404NotFound);
        var links = await db.AssetRelations.Where(r => r.SourceId == id || r.TargetId == id)
            .OrderBy(r => r.Kind).ThenBy(r => r.Id)
            .Select(r => new AssetRelationDto(r.Id, r.SourceId, r.TargetId, r.Kind, r.FirstUnit, r.Height, r.Face, r.Kind == "rackMount" ? r.PatchCords : null)).ToListAsync(token);
        return new(StatusCodes.Status200OK, links);
    }

    public async Task<ApiOperationResult> AddRelationAsync(Guid id, CreateAssetRelationDto dto, CancellationToken token = default)
    {
        var source = await db.Assets.FirstOrDefaultAsync(a => a.Id == id, token);
        if (source is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(source.OrganizationId, "assets", true, id))
            return new(StatusCodes.Status403Forbidden);
        if (!AssetRelation.IsValid(id, dto.TargetId, dto.Kind) ||
            !await db.Assets.AnyAsync(a => a.OrganizationId == source.OrganizationId && a.Id == dto.TargetId, token))
            return new(StatusCodes.Status400BadRequest, "Invalid asset relation.");
        if (await db.AssetRelations.AnyAsync(r => r.SourceId == id && r.TargetId == dto.TargetId && r.Kind == dto.Kind, token))
            return new(StatusCodes.Status409Conflict);
        await using var tx = dto.Kind == "rackMount" ? await db.Database.BeginTransactionAsync(token) : null;
        if (tx != null)
        {
            foreach (var endpoint in new[] { id, dto.TargetId }.Order()) await LockAssetAsync(endpoint, token);
            await db.Entry(source).ReloadAsync(token);
            if (source.Type != AssetType.Rack || !AssetRelation.Fits(source.RackUnits, dto.FirstUnit, dto.Height, "both") ||
                !await db.Assets.AnyAsync(a => a.Id == dto.TargetId && a.Type != AssetType.Rack && a.Type != AssetType.VirtualMachine, token))
                return new(400);
            if (await PositionOccupiedAsync(source, dto.FirstUnit!.Value, dto.Height!.Value, null, token) ||
                await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.TargetId == dto.TargetId && r.Kind == "rackMount", token)) return new(409);
        }
        else if (dto.FirstUnit != null || dto.Height != null || dto.Face != null) return new(400);
        var link = new AssetRelation { FirstUnit = dto.FirstUnit, Height = dto.Height, Face = dto.Kind == "rackMount" ? "both" : null, OrganizationId = source.OrganizationId, SourceId = id, TargetId = dto.TargetId, Kind = dto.Kind };
        db.AssetRelations.Add(link);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" or "23503" })
        {
            return new(StatusCodes.Status409Conflict);
        }
        if (tx != null) await tx.CommitAsync(token);
        return new(StatusCodes.Status201Created, new AssetRelationDto(link.Id, id, link.TargetId, link.Kind, link.FirstUnit, link.Height, link.Face));
    }

    private async Task LockAssetAsync(Guid id, CancellationToken token)
    {
        if (db.Database.IsNpgsql())
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"Assets\" WHERE \"Id\" = {id} FOR UPDATE", token);
    }

    public async Task<ApiOperationResult> RemoveRelationAsync(Guid id, Guid relationId, CancellationToken token = default)
    {
        var link = await db.AssetRelations.FirstOrDefaultAsync(r => r.SourceId == id && r.Id == relationId, token);
        if (link is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(link.OrganizationId, "assets", true, id))
            return new(StatusCodes.Status403Forbidden);
        await using var tx = link.Kind == "rackMount" ? await db.Database.BeginTransactionAsync(token) : null;
        if (tx != null)
        {
            foreach (var endpoint in new[] { id, link.TargetId }.Order()) await LockAssetAsync(endpoint, token);
            await db.Entry(link).ReloadAsync(token);
            if (db.Entry(link).State == EntityState.Detached) return new(404);
            if (link.PatchCords.Count > 0)
            {
                var rack = await db.Assets.SingleOrDefaultAsync(a => a.Id == id, token);
                var device = await db.Assets.SingleOrDefaultAsync(a => a.Id == link.TargetId, token);
                if (rack == null || device == null) return new(404);
                SyncPorts(rack, device, link.PatchCords, false);
            }
        }
        db.AssetRelations.Remove(link);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(StatusCodes.Status404NotFound); }
        if (tx != null) await tx.CommitAsync(token);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> ToggleStarAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var asset = await db.Assets.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (asset is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(asset.OrganizationId, "assets", write: true, asset.Id))
            return new(StatusCodes.Status403Forbidden);

        asset.Starred = !asset.Starred;
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status200OK, new AssetStarredDto(asset.Starred));
    }
}

public sealed record AssetStarredDto(bool Starred);
