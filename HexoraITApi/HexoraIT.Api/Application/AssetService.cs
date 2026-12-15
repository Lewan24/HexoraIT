using System.Text.Json;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IAssetService
{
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
    Task<ApiOperationResult> GetRelationsAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> AddRelationAsync(Guid id, CreateAssetRelationDto dto, CancellationToken token = default);
    Task<ApiOperationResult> RemoveRelationAsync(Guid id, Guid relationId, CancellationToken token = default);
    Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed partial class AssetService(
    AppDbContext db,
    AppMapper mapper,
    ICurrentUserContext userContext) : IAssetService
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
        var asset = mapper.Create(dto);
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
        mapper.Update(dto with { Location = path }, asset);
        asset.LocationId = dto.LocationId;
        asset.TechnicalOwner = dto.TechnicalOwner?.Trim() ?? asset.TechnicalOwner;
        asset.Criticality = dto.Criticality ?? asset.Criticality;
        asset.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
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

    public async Task<ApiOperationResult> GetRelationsAsync(Guid id, CancellationToken token = default)
    {
        if (!await db.Assets.AnyAsync(a => a.Id == id, token)) return new(StatusCodes.Status404NotFound);
        var links = await db.AssetRelations.Where(r => r.SourceId == id || r.TargetId == id)
            .OrderBy(r => r.Kind).ThenBy(r => r.Id)
            .Select(r => new AssetRelationDto(r.Id, r.SourceId, r.TargetId, r.Kind)).ToListAsync(token);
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
        var link = new AssetRelation { OrganizationId = source.OrganizationId, SourceId = id, TargetId = dto.TargetId, Kind = dto.Kind };
        db.AssetRelations.Add(link);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" or "23503" })
        {
            return new(StatusCodes.Status409Conflict);
        }
        return new(StatusCodes.Status201Created, new AssetRelationDto(link.Id, id, link.TargetId, link.Kind));
    }

    public async Task<ApiOperationResult> RemoveRelationAsync(Guid id, Guid relationId, CancellationToken token = default)
    {
        var link = await db.AssetRelations.FirstOrDefaultAsync(r => r.SourceId == id && r.Id == relationId, token);
        if (link is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(link.OrganizationId, "assets", true, id))
            return new(StatusCodes.Status403Forbidden);
        db.AssetRelations.Remove(link);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(StatusCodes.Status404NotFound); }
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
