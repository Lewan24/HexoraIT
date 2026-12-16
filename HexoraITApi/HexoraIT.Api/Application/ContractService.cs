using HexoraITApi.Domain;
using HexoraITApi.Api.Interfaces;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IContractService
{
    Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken token = default);
    Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateContractDto dto, CancellationToken token = default);
    Task<ApiOperationResult> UpdateAsync(Guid id, UpdateContractDto dto, CancellationToken token = default);
    Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> UploadDocumentAsync(Guid id, IFormFile file, CancellationToken token = default);
    Task<ApiOperationResult> DownloadDocumentAsync(Guid id, CancellationToken token = default);
}

public sealed class ContractService(AppDbContext db, AppMapper mapper, ICurrentUserContext userContext, IFileStorage storage,
    ILogger<ContractService> logger) : IContractService
{
    public async Task<ApiOperationResult> GetAllAsync(Guid? organizationId, PaginationParameters? pagination, CancellationToken token = default)
    {
        if (!Pagination.TryResolve(pagination, out var window)) return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        if (organizationId is { } organization && !await userContext.HasPermissionAsync(organization, "contracts")) return new(StatusCodes.Status403Forbidden);
        var query = db.Contracts.AsQueryable(); if (organizationId is { } id) query = query.Where(item => item.OrganizationId == id);
        var total = await query.CountAsync(token);
        var page = await query.AsNoTracking().OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(item => item.Id)
            .Skip(window.Offset).Take(window.PageSize).ToListAsync(token);
        var items = await VisibleAsync(page, token);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(total, window));
    }
    public async Task<ApiOperationResult> GetByIdAsync(Guid id, CancellationToken token = default)
    { var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); return item is null ? new(StatusCodes.Status404NotFound) : new(StatusCodes.Status200OK, (await VisibleAsync([item], token)).Single()); }
    public async Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateContractDto dto, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "contracts", true)) return new(StatusCodes.Status403Forbidden);
        if (dto.Service is { Scheduled: true } schedule)
        {
            if (schedule.NextDate(dto.StartDate, dto.StartDate) is not { } due) return new(400);
            dto = dto with { AutoRenew = true, EndDate = due, Service = schedule with { RenewalDate = due } };
        }
        if (dto.Service is { } service && (!service.Valid(dto.EndDate) || dto.StartDate > dto.EndDate ||
            dto.Value < 0 || !await ValidLinksAsync(organizationId, service, token))) return new(400);
        var item = mapper.Create(dto); item.OrganizationId = organizationId; item.Status = CalculateStatus(item.EndDate);
        db.Contracts.Add(item); await db.SaveChangesAsync(token);
        return new(StatusCodes.Status201Created, mapper.ToDto(item), $"/api/contracts/{item.Id}");
    }
    public async Task<ApiOperationResult> UpdateAsync(Guid id, UpdateContractDto dto, CancellationToken token = default)
    {
        var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "contracts", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        if (item.Service != null && dto.Service == null) return new(400);
        if (item.ServiceVersion != dto.ServiceVersion) return new(409);
        if (dto.Service is { Scheduled: true } schedule)
        {
            var same = item.Service is { Scheduled: true } old && old.Billing == schedule.Billing &&
                old.IntervalDays == schedule.IntervalDays && item.StartDate == dto.StartDate;
            var due = dto.ConfirmRenewal ? schedule.NextDate(dto.StartDate, item.EndDate)
                : same ? item.EndDate : schedule.NextDate(dto.StartDate, item.Renewals.LastOrDefault()?.OldEnd ?? dto.StartDate);
            if (due == null) return new(400);
            dto = dto with { AutoRenew = true, EndDate = due.Value, Service = schedule with { RenewalDate = due } };
        }
        if (dto.Service is { } service)
        {
            if (!service.Valid(dto.EndDate) || dto.StartDate > dto.EndDate || dto.Value < 0 ||
                !await ValidLinksAsync(item.OrganizationId, service, token)) return new(400);
            if (item.Service is { } previous)
            {
                var visible = (await VisibleAsync([item], token)).Single().Service!;
                dto = dto with { Service = service with
                {
                    AssetId = service.AssetId ?? (visible.AssetId == null ? previous.AssetId : null),
                    LicenseId = service.LicenseId ?? (visible.LicenseId == null ? previous.LicenseId : null),
                    ArticleId = service.ArticleId ?? (visible.ArticleId == null ? previous.ArticleId : null),
                    PasswordId = service.PasswordId ?? (visible.PasswordId == null ? previous.PasswordId : null)
                }};
            }
        }
        if (dto.ConfirmRenewal)
        {
            if (item.Service == null || dto.EndDate <= item.EndDate || dto.Service == null ||
                dto.Service.RenewalDate <= item.EndDate || dto.Service.NoticeDate <= item.EndDate) return new(400);
            item.Renewals.Add(new(DateTime.UtcNow, item.EndDate, dto.EndDate, item.Value, dto.Value, item.Currency, dto.Currency, dto.PaidOn));
        }
        mapper.Update(dto, item);
        if (dto.Service != null) item.ServiceVersion++;
        item.Status = CalculateStatus(item.EndDate);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        return new(StatusCodes.Status204NoContent);
    }
    public async Task<ApiOperationResult> DeleteAsync(Guid id, CancellationToken token = default)
    {
        var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "contracts", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        var path = item.DocumentBlobPath; db.Contracts.Remove(item); await db.SaveChangesAsync(token);
        if (path is not null) await DeleteBlobSafelyAsync(path, "after deleting its metadata");
        return new(StatusCodes.Status204NoContent);
    }
    public async Task<ApiOperationResult> ToggleStarAsync(Guid id, CancellationToken token = default)
    {
        var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "contracts", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        item.Starred = !item.Starred; await db.SaveChangesAsync(token); return new(StatusCodes.Status200OK, new ContractStarredDto(item.Starred));
    }
    public async Task<ApiOperationResult> UploadDocumentAsync(Guid id, IFormFile file, CancellationToken token = default)
    {
        var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); if (item is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(item.OrganizationId, "contracts", true, item.Id)) return new(StatusCodes.Status403Forbidden);
        ValidatedUpload validated; try { validated = await FileUploadSecurity.ValidateAsync(file, 20_000_000, token); } catch (InvalidDataException ex) { return new(StatusCodes.Status400BadRequest, ex.Message); }
        var oldPath = item.DocumentBlobPath;
        await using var content = file.OpenReadStream();
        var path = await storage.SaveAsync(content, validated.FileName, validated.ContentType);
        item.DocumentName = validated.FileName; item.DocumentMimeType = validated.ContentType; item.DocumentSize = file.Length; item.DocumentBlobPath = path;
        try { await db.SaveChangesAsync(token); } catch { await DeleteBlobSafelyAsync(path, "after a database failure"); throw; }
        if (oldPath is not null) await DeleteBlobSafelyAsync(oldPath, "after replacing it");
        return new(StatusCodes.Status200OK, (await VisibleAsync([item], token)).Single());
    }
    public async Task<ApiOperationResult> DownloadDocumentAsync(Guid id, CancellationToken token = default)
    {
        var item = await db.Contracts.FirstOrDefaultAsync(x => x.Id == id, token); if (item?.DocumentBlobPath is null) return new(StatusCodes.Status404NotFound);
        var stream = await storage.OpenAsync(item.DocumentBlobPath);
        var type = FileUploadSecurity.CanRenderInline(item.DocumentName ?? "", item.DocumentMimeType ?? "") ? item.DocumentMimeType! : "application/octet-stream";
        return new(StatusCodes.Status200OK, new DocumentDownload(stream, type, FileUploadSecurity.SafeDownloadName(item.DocumentName ?? "download")));
    }
    private async Task DeleteBlobSafelyAsync(string path, string reason) { try { await storage.DeleteAsync(path); } catch (Exception ex) { logger.LogWarning(ex, "Unable to remove contract blob {BlobPath} {Reason}.", path, reason); } }
    private async Task<bool> ValidLinksAsync(Guid org, ExternalService s, CancellationToken token) =>
        (s.AssetId == null || await db.Assets.AnyAsync(x => x.OrganizationId == org && x.Id == s.AssetId, token)) &&
        (s.LicenseId == null || await db.Licenses.AnyAsync(x => x.OrganizationId == org && x.Id == s.LicenseId, token)) &&
        (s.ArticleId == null || await db.KnowledgeArticles.AnyAsync(x => x.OrganizationId == org && x.Id == s.ArticleId, token)) &&
        (s.PasswordId == null || await db.Passwords.AnyAsync(x => x.OrganizationId == org && x.Id == s.PasswordId, token));

    private async Task<List<ContractDto>> VisibleAsync(List<Contract> items, CancellationToken token)
    {
        var links = items.Where(c => c.Service != null).Select(c => c.Service!).ToList();
        async Task<HashSet<(Guid, Guid)>> Allowed<T>(IQueryable<T> query, Func<ExternalService, Guid?> key) where T : BaseEntity
        {
            var ids = links.Select(key).OfType<Guid>().Distinct().ToArray();
            if (ids.Length == 0) return [];
            var rows = await query.Where(x => ids.Contains(x.Id)).Select(x => new { x.OrganizationId, x.Id }).ToListAsync(token);
            return rows.Select(x => (x.OrganizationId, x.Id)).ToHashSet();
        }
        var assets = await Allowed(db.Assets, s => s.AssetId);
        var licenses = await Allowed(db.Licenses, s => s.LicenseId);
        var articles = await Allowed(db.KnowledgeArticles, s => s.ArticleId);
        var passwords = await Allowed(db.Passwords, s => s.PasswordId);
        return items.Select(c =>
        {
            var dto = mapper.ToDto(c);
            if (dto.Service is not { } s) return dto;
            Guid? Safe(Guid? id, HashSet<(Guid, Guid)> allowed) =>
                id.HasValue && allowed.Contains((c.OrganizationId, id.Value)) ? id : null;
            return dto with { Status = CalculateStatus(c.EndDate), Service = s with
            {
                AssetId = Safe(s.AssetId, assets), ArticleId = Safe(s.ArticleId, articles),
                PasswordId = Safe(s.PasswordId, passwords), LicenseId = Safe(s.LicenseId, licenses)
            }};
        }).ToList();
    }

    private static ContractStatus CalculateStatus(DateOnly end) { var days = end.DayNumber - DateOnly.FromDateTime(DateTime.UtcNow).DayNumber; return days < 0 ? ContractStatus.Expired : days <= 60 ? ContractStatus.Expiring : ContractStatus.Active; }
}
public sealed record ContractStarredDto(bool Starred);
