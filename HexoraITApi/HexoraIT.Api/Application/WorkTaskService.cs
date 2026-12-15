using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IWorkTaskService
{
    Task<ApiOperationResult> GetAllAsync(Guid? organizationId, Guid? projectId, PaginationParameters? pagination, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateWorkTaskDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> UpdateAsync(Guid id, UpdateWorkTaskDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> UpdateStatusAsync(Guid id, UpdateTaskStatusDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed class WorkTaskService(AppDbContext db, AppMapper mapper, ICurrentUserContext userContext, INotificationService? notifications = null) : IWorkTaskService
{
    public async Task<ApiOperationResult> GetAllAsync(Guid? organizationId, Guid? projectId, PaginationParameters? pagination, CancellationToken cancellationToken = default)
    {
        if (!Pagination.TryResolve(pagination, out var window)) return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        if (organizationId is { } organization && !await userContext.HasPermissionAsync(organization, "tasks")) return new(StatusCodes.Status403Forbidden);
        var query = db.Tasks.AsQueryable();
        if (organizationId is { } id) query = query.Where(item => item.OrganizationId == id);
        if (projectId is { } project) query = query.Where(item => item.ProjectId == project);
        var total = await query.CountAsync(cancellationToken);
        var page = query.OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(item => item.Id)
            .Skip(window.Offset).Take(window.PageSize);
        var items = await mapper.Project(page).ToListAsync(cancellationToken);
        await AssetLinks.FilterAsync(db, items.Select(t => t.AssetIds), cancellationToken);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(total, window));
    }

    public async Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.Tasks.AsNoTracking().FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        var dto = mapper.ToDto(item);
        await AssetLinks.FilterAsync(db, [dto.AssetIds], cancellationToken);
        return new(StatusCodes.Status200OK, dto);
    }

    public async Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateWorkTaskDto dto, CancellationToken cancellationToken = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "tasks", write: true)) return new(StatusCodes.Status403Forbidden);
        if (!await ProjectIsAvailableAsync(organizationId, dto.ProjectId, cancellationToken)) return new(StatusCodes.Status400BadRequest, "Project is not available in this organization.");
        var item = mapper.Create(dto);
        item.OrganizationId = organizationId;
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        item.CreatedAt = DateTime.UtcNow;
        item.CreatedByUserId = userContext.UserId;
        item.CreatedByName = await db.Users.Where(user => user.Id == userContext.UserId).Select(user => user.DisplayName).SingleAsync(cancellationToken);
        db.Tasks.Add(item);
        await db.SaveChangesAsync(cancellationToken);
        if (notifications is not null && await db.Users.AnyAsync(user => user.Id == userContext.UserId && user.SystemRole == SystemRole.Client, cancellationToken))
            await notifications.NotifyAsync(organizationId, "client_task_created", $"New client task: {item.Title}",
                $"Client {item.CreatedByName} created task '{item.Title}'.", cancellationToken);
        return new(StatusCodes.Status201Created, mapper.ToDto(item), $"/api/tasks/{item.Id}");
    }

    public async Task<ApiOperationResult> UpdateAsync(Guid id, UpdateWorkTaskDto dto, CancellationToken cancellationToken = default)
    {
        var item = await db.Tasks.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "tasks", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        if (!await ProjectIsAvailableAsync(item.OrganizationId, dto.ProjectId, cancellationToken)) return new(StatusCodes.Status400BadRequest, "Project is not available in this organization.");
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        mapper.Update(dto, item);
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> UpdateStatusAsync(Guid id, UpdateTaskStatusDto dto, CancellationToken cancellationToken = default)
    {
        if (dto.Status is null || !Enum.IsDefined(dto.Status.Value)) return new(StatusCodes.Status400BadRequest);
        var item = await db.Tasks.FirstOrDefaultAsync(task => task.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "tasks", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        item.Status = dto.Status.Value;
        try { await db.SaveChangesAsync(cancellationToken); }
        catch (DbUpdateConcurrencyException) { return new(StatusCodes.Status409Conflict, "Task changed while saving. Refresh and try again."); }
        return new(StatusCodes.Status200OK, new UpdateTaskStatusDto(item.Status));
    }

    public async Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.Tasks.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "tasks", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        db.Tasks.Remove(item);
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status204NoContent);
    }

    private async Task<bool> ProjectIsAvailableAsync(Guid organizationId, Guid? projectId, CancellationToken cancellationToken) =>
        projectId is null || await db.Projects.AnyAsync(project => project.Id == projectId && project.OrganizationId == organizationId, cancellationToken);
}
