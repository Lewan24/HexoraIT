using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IIncidentService
{
    Task<byte[]?> PhotoAsync(Guid id, Guid photoId, CancellationToken token);
    Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateIncidentDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> UpdateAsync(Guid id, UpdateIncidentDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed class IncidentService(AppDbContext db, AppMapper mapper, ICurrentUserContext userContext, INotificationService? notifications = null) : IIncidentService
{
    public async Task<byte[]?> PhotoAsync(Guid id, Guid photoId, CancellationToken token)
    {
        var visible = await db.Incidents.AnyAsync(i => i.Id == id, token);
        if (!visible && !await db.Incidents.IgnoreQueryFilters(["OrganizationAccess"]).AnyAsync(i =>
            i.Id == id && i.CreatedByUserId == userContext.UserId &&
            db.UserOrganizations.Any(m => m.OrganizationId == i.OrganizationId && m.UserId == userContext.UserId &&
                m.User.SystemRole == SystemRole.Client && m.User.IsActive && !m.User.IsBlocked &&
                !m.Organization.IsArchived && !m.Organization.IsDeleted), token)) return null;
        return await db.IncidentPhotos.Where(p => p.IncidentId == id && p.Id == photoId)
            .Select(p => p.Content).SingleOrDefaultAsync(token);
    }

    public async Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken cancellationToken = default)
    {
        if (!Pagination.TryResolve(pagination, out var window))
            return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        if (organizationId is { } organization && !await userContext.HasPermissionAsync(organization, "incidents"))
            return new(StatusCodes.Status403Forbidden);

        var query = db.Incidents.AsQueryable();
        if (organizationId is { } id) query = query.Where(item => item.OrganizationId == id);
        var totalCount = await query.CountAsync(cancellationToken);
        var page = query.OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(item => item.Id)
            .Skip(window.Offset).Take(window.PageSize);
        var items = await mapper.Project(page).ToListAsync(cancellationToken);
        await AssetLinks.FilterAsync(db, items.Select(i => i.AssetIds), cancellationToken);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(totalCount, window));
    }

    public async Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.Incidents.AsNoTracking().FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        var dto = mapper.ToDto(item);
        await AssetLinks.FilterAsync(db, [dto.AssetIds], cancellationToken);
        return new(StatusCodes.Status200OK, dto);
    }

    public async Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateIncidentDto dto, CancellationToken cancellationToken = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "incidents", write: true))
            return new(StatusCodes.Status403Forbidden);
        var item = mapper.Create(dto);
        item.OrganizationId = organizationId;
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        if (!TaskPhotos.Apply(db, item, dto.PhotoChanges)) return new(400);
        db.Incidents.Add(item);
        await db.SaveChangesAsync(cancellationToken);
        if (notifications is not null)
            await notifications.NotifyAsync(organizationId, "incident_created", "Nowy incydent",
                $"Zarejestrowano incydent „{item.Title}”. Poziom: {item.Severity}.", cancellationToken, item.Id);
        return new(StatusCodes.Status201Created, mapper.ToDto(item), $"/api/incidents/{item.Id}");
    }

    public async Task<ApiOperationResult> UpdateAsync(Guid id, UpdateIncidentDto dto, CancellationToken cancellationToken = default)
    {
        var item = await db.Incidents.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "incidents", write: true, item.Id))
            return new(StatusCodes.Status403Forbidden);
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        if (!TaskPhotos.Apply(db, item, dto.PhotoChanges)) return new(400);
        var before = item.Status;
        mapper.Update(dto, item);
        if (item.CreatedByUserId.HasValue) item.ClientEditLocked = true;
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        if (notifications is not null && item.CreatedByUserId.HasValue && item.CreatedByUserId != userContext.UserId &&
            before != item.Status && item.Status == IncidentStatus.Closed)
            await notifications.NotifyAsync(item.OrganizationId, "client_incident_closed", "Incydent został zamknięty",
                $"Zgłoszenie „{item.Title}” zostało zamknięte. Szczegóły znajdziesz w swoich zgłoszeniach.", cancellationToken, item.Id);
        if (notifications is not null && before != item.Status)
            await notifications.NotifyAsync(item.OrganizationId, "incident_status_changed", "Zmiana statusu incydentu",
                $"„{item.Title}”: {before} → {item.Status}.", cancellationToken, item.Id);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.Incidents.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "incidents", write: true, item.Id))
            return new(StatusCodes.Status403Forbidden);
        db.Incidents.Remove(item);
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status204NoContent);
    }
}
