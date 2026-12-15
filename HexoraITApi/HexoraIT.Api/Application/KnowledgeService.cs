using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IKnowledgeService
{
    Task<ApiOperationResult> HistoryAsync(Guid id, int page, CancellationToken token);
    Task<ApiOperationResult> CommandAsync(Guid id, ArticleCommand command, CancellationToken token);
    Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateKnowledgeArticleDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> UpdateAsync(Guid id, UpdateKnowledgeArticleDto dto, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
    Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken cancellationToken = default);
}

public sealed partial class KnowledgeService(AppDbContext db, AppMapper mapper, ICurrentUserContext userContext) : IKnowledgeService
{
    public async Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken cancellationToken = default)
    {
        if (!Pagination.TryResolve(pagination, out var window))
            return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        if (organizationId is { } organization && !await userContext.HasPermissionAsync(organization, "knowledge"))
            return new(StatusCodes.Status403Forbidden);
        var query = db.KnowledgeArticles.AsQueryable();
        if (organizationId is { } id) query = query.Where(item => item.OrganizationId == id);
        var totalCount = await query.CountAsync(cancellationToken);
        var page = query.OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(item => item.Id)
            .Skip(window.Offset).Take(window.PageSize);
        var items = await mapper.Project(page).ToListAsync(cancellationToken);
        await AssetLinks.FilterAsync(db, items.Select(a => a.AssetIds), cancellationToken);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(totalCount, window));
    }

    public async Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.KnowledgeArticles.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        var dto = mapper.ToDto(item);
        await AssetLinks.FilterAsync(db, [dto.AssetIds], cancellationToken);
        return new(StatusCodes.Status200OK, dto);
    }

    public async Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateKnowledgeArticleDto dto, CancellationToken cancellationToken = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "knowledge", write: true))
            return new(StatusCodes.Status403Forbidden);
        var item = mapper.Create(dto);
        item.OrganizationId = organizationId;
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        item.UpdatedAt = DateTime.UtcNow;
        item.ChangeToken = Guid.NewGuid();
        if (!Configure(item, dto.Settings)) return new(400);
        if (dto.Settings?.Draft == true) item.State = "draft";
        db.KnowledgeArticles.Add(item);
        await RecordAsync(item, "version", dto.Settings?.Reason ?? "", cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status201Created, mapper.ToDto(item), $"/api/knowledge/{item.Id}");
    }

    public async Task<ApiOperationResult> UpdateAsync(Guid id, UpdateKnowledgeArticleDto dto, CancellationToken cancellationToken = default)
    {
        var item = await db.KnowledgeArticles.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "knowledge", write: true, item.Id))
            return new(StatusCodes.Status403Forbidden);
        if (!await AssetLinks.SetAsync(db, item, dto.AssetIds, cancellationToken))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        if (dto.Settings is { } settings && settings.ChangeToken != item.ChangeToken) return new(409);
        if (item.State == "retired") return new(409);
        await EnsureBaselineAsync(item, cancellationToken);
        mapper.Update(dto, item);
        if (!Configure(item, dto.Settings)) return new(400);
        if (dto.Settings?.Draft == true || item.State == "pending") item.State = "draft";
        return await ReviseAsync(item, dto.Settings?.Reason ?? "", cancellationToken);
    }

    public async Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.KnowledgeArticles.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "knowledge", write: true, item.Id))
            return new(StatusCodes.Status403Forbidden);
        db.KnowledgeArticles.Remove(item);
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var item = await db.KnowledgeArticles.FirstOrDefaultAsync(candidate => candidate.Id == id, cancellationToken);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "knowledge", write: true, item.Id))
            return new(StatusCodes.Status403Forbidden);
        item.Starred = !item.Starred;
        await db.SaveChangesAsync(cancellationToken);
        return new(StatusCodes.Status200OK, new KnowledgeStarredDto(item.Starred));
    }
}

public sealed record KnowledgeStarredDto(bool Starred);
