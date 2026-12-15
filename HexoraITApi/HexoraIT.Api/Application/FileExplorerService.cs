using System.Security.Cryptography;
using System.Text;
using HexoraITApi.Api.Interfaces;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IFileExplorerService
{
    Task<ApiOperationResult> GetFoldersAsync(Guid organizationId, Guid? parentFolderId, PaginationParameters? pagination, CancellationToken token = default);
    Task<ApiOperationResult> CreateFolderAsync(Guid organizationId, CreateFolderDto dto, CancellationToken token = default);
    Task<ApiOperationResult> DeleteFolderAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> GetFilesAsync(Guid organizationId, Guid? folderId, PaginationParameters? pagination, CancellationToken token = default, bool networkProjects = false, Guid? assetId = null);
    Task<ApiOperationResult> UploadAsync(Guid organizationId, Guid? folderId, IFormFile file, CancellationToken token = default, bool networkProject = false);
    Task<ApiOperationResult> ReplaceAsync(Guid id, IFormFile file, CancellationToken token = default, string? revision = null);
    Task<ApiOperationResult> GetContentAsync(Guid id, bool download, CancellationToken token = default);
    Task<ApiOperationResult> DeleteFileAsync(Guid id, CancellationToken token = default);
    Task<ApiOperationResult> RenameFolderAsync(Guid id, RenameFolderDto dto, CancellationToken token = default);
    Task<ApiOperationResult> MoveFolderAsync(Guid id, MoveFolderDto dto, CancellationToken token = default);
    Task<ApiOperationResult> SetAssetsAsync(Guid id, FileAssetsDto dto, CancellationToken token = default);
    Task<ApiOperationResult> RenameFileAsync(Guid id, RenameFileDto dto, CancellationToken token = default);
    Task<ApiOperationResult> MoveFileAsync(Guid id, MoveFileDto dto, CancellationToken token = default);
}

public sealed class FileExplorerService(AppDbContext db, AppMapper mapper, ICurrentUserContext userContext,
    IFileStorage storage, ILogger<FileExplorerService> logger) : IFileExplorerService
{
    public async Task<ApiOperationResult> GetFoldersAsync(Guid organizationId, Guid? parentFolderId, PaginationParameters? pagination, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "files")) return new(StatusCodes.Status403Forbidden);
        if (!Pagination.TryResolve(pagination, out var window)) return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        var query = db.FileFolders.Where(folder => folder.OrganizationId == organizationId && folder.ParentFolderId == parentFolderId);
        var total = await query.CountAsync(token);
        var page = query.OrderBy(folder => folder.SortIndex ?? int.MaxValue).ThenBy(folder => folder.Id)
            .Skip(window.Offset).Take(window.PageSize);
        var items = await mapper.Project(page).ToListAsync(token);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(total, window));
    }

    public async Task<ApiOperationResult> CreateFolderAsync(Guid organizationId, CreateFolderDto dto, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "files", true)) return new(StatusCodes.Status403Forbidden);
        if (string.IsNullOrWhiteSpace(dto.Name)) return new(StatusCodes.Status400BadRequest, "Folder name is required.");
        if (dto.ParentFolderId is { } parentId && !await db.FileFolders.AnyAsync(folder => folder.Id == parentId && folder.OrganizationId == organizationId, token))
            return new(StatusCodes.Status400BadRequest, "Parent folder does not exist in this organization.");
        var folder = new FileFolder { OrganizationId = organizationId, Name = dto.Name.Trim(), ParentFolderId = dto.ParentFolderId };
        db.FileFolders.Add(folder); await db.SaveChangesAsync(token);
        return new(StatusCodes.Status200OK, mapper.ToDto(folder));
    }

    public async Task<ApiOperationResult> DeleteFolderAsync(Guid id, CancellationToken token = default)
    {
        var folder = await db.FileFolders.FirstOrDefaultAsync(item => item.Id == id, token); if (folder is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(folder.OrganizationId, "files", true, folder.Id)) return new(StatusCodes.Status403Forbidden);
        await using var transaction = await db.Database.BeginTransactionAsync(token);
        var folderIds = new List<Guid> { id }; var frontier = new List<Guid> { id };
        while (frontier.Count > 0)
        {
            var children = await db.FileFolders.Where(item => item.ParentFolderId != null && frontier.Contains(item.ParentFolderId.Value))
                .Select(item => item.Id).ToListAsync(token);
            if (children.Count == 0) break; folderIds.AddRange(children); frontier = children;
        }
        var files = await db.StoredFiles.IgnoreQueryFilters().Where(file => file.OrganizationId == folder.OrganizationId && file.FolderId != null && folderIds.Contains(file.FolderId.Value)).ToListAsync(token);
        foreach (var file in files)
            if (!await userContext.HasPermissionAsync(folder.OrganizationId, "files", true, file.Id)) return new(StatusCodes.Status403Forbidden);
        db.StoredFiles.RemoveRange(files);
        db.FileFolders.RemoveRange(await db.FileFolders.Where(item => folderIds.Contains(item.Id)).ToListAsync(token));
        await db.SaveChangesAsync(token); await transaction.CommitAsync(token);
        foreach (var file in files) await DeleteBlobSafelyAsync(file.BlobPath, "after deleting its metadata");
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> GetFilesAsync(Guid organizationId, Guid? folderId, PaginationParameters? pagination, CancellationToken token = default, bool networkProjects = false, Guid? assetId = null)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "files")) return new(StatusCodes.Status403Forbidden);
        if (!Pagination.TryResolve(pagination, out var window)) return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        var query = db.StoredFiles.Where(file => file.OrganizationId == organizationId);
        if (assetId is { } device)
        {
            if (networkProjects || folderId.HasValue) return new(StatusCodes.Status400BadRequest);
            if (!await db.Assets.AnyAsync(a => a.Id == device && a.OrganizationId == organizationId, token))
                return new(StatusCodes.Status404NotFound);
            query = query.Where(f => f.MimeType != NetworkProjectFile.ContentType);
            if (db.Database.IsNpgsql())
                query = query.Where(f => EF.Functions.JsonContains(f.AssetIds, $"[\"{device}\"]"));
            else
            {
                // Providers without jsonb cannot translate Contains on a converted list.
                var links = await query.Select(f => new { f.Id, f.AssetIds }).ToListAsync(token);
                var ids = links.Where(f => f.AssetIds.Contains(device)).Select(f => f.Id).ToArray();
                query = query.Where(f => ids.Contains(f.Id));
            }
        }
        else query = networkProjects
            ? query.Where(file => file.MimeType == NetworkProjectFile.ContentType)
            : query.Where(file => file.MimeType != NetworkProjectFile.ContentType &&
                (file.FolderId == folderId || (folderId == null && !db.FileFolders.Any(folder => folder.Id == file.FolderId && folder.OrganizationId == organizationId))));
        var total = await query.CountAsync(token);
        var page = query.OrderBy(file => file.SortIndex ?? int.MaxValue).ThenBy(file => file.Id)
            .Skip(window.Offset).Take(window.PageSize);
        var items = await mapper.Project(page).ToListAsync(token);
        await AssetLinks.FilterAsync(db, items.Select(file => file.AssetIds), token);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(total, window));
    }

    public async Task<ApiOperationResult> SetAssetsAsync(Guid id, FileAssetsDto dto, CancellationToken token = default)
    {
        var file = await db.StoredFiles.FirstOrDefaultAsync(f => f.Id == id && f.MimeType != NetworkProjectFile.ContentType, token);
        if (file is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(file.OrganizationId, "files", true, id))
            return new(StatusCodes.Status403Forbidden);
        if (dto.AssetIds is null || !await AssetLinks.SetAsync(db, file, dto.AssetIds, token))
            return new(StatusCodes.Status400BadRequest, "Invalid asset selection.");
        await db.SaveChangesAsync(token);
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> UploadAsync(Guid organizationId, Guid? folderId, IFormFile file, CancellationToken token = default, bool networkProject = false)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "files", true)) return new(StatusCodes.Status403Forbidden);
        if (networkProject && folderId is not null) return new(StatusCodes.Status400BadRequest, "Network projects are stored in the network project library.");
        ValidatedUpload validated;
        try
        {
            validated = networkProject
                ? await NetworkProjectFile.ValidateAsync(file, token)
                : await FileUploadSecurity.ValidateAsync(file, FileUploadSecurity.MaxFileBytes, token);
        }
        catch (InvalidDataException ex) { return new(StatusCodes.Status400BadRequest, ex.Message); }
        if (folderId is { } target && !await db.FileFolders.AnyAsync(folder => folder.Id == target && folder.OrganizationId == organizationId, token))
            return new(StatusCodes.Status400BadRequest, "Target folder does not exist.");
        await using var content = file.OpenReadStream();
        var path = await storage.SaveAsync(content, validated.FileName, validated.ContentType);
        var stored = new StoredFile { OrganizationId = organizationId, Name = validated.FileName, MimeType = validated.ContentType, Size = file.Length, BlobPath = path, FolderId = folderId };
        db.StoredFiles.Add(stored);
        try { await db.SaveChangesAsync(token); } catch { await DeleteBlobSafelyAsync(path, "after a database failure"); throw; }
        return new(StatusCodes.Status200OK, mapper.ToDto(stored));
    }

    public async Task<ApiOperationResult> ReplaceAsync(Guid id, IFormFile file, CancellationToken token = default, string? revision = null)
    {
        var stored = await db.StoredFiles.FirstOrDefaultAsync(item => item.Id == id, token);
        if (stored is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(stored.OrganizationId, "files", true, stored.Id))
            return new(StatusCodes.Status403Forbidden);
        var networkProject = stored.MimeType == NetworkProjectFile.ContentType;
        var editing = revision is not null;
        if (editing && (revision != ContentRevision(stored) || (!networkProject && file.FileName != stored.Name)))
            return ContentConflict();
        ValidatedUpload validated;
        try
        {
            validated = networkProject
                ? await NetworkProjectFile.ValidateAsync(file, token)
                : await FileUploadSecurity.ValidateAsync(file, FileUploadSecurity.MaxFileBytes, token, allowEmptyText: editing);
        }
        catch (InvalidDataException ex) { return new(StatusCodes.Status400BadRequest, ex.Message); }
        await using var content = file.OpenReadStream();
        var path = await storage.SaveAsync(content, validated.FileName, validated.ContentType);
        var previousPath = stored.BlobPath;
        stored.BlobPath = path;
        if (!editing && !networkProject) stored.Name = validated.FileName;
        stored.MimeType = validated.ContentType;
        stored.Size = file.Length;
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException)
        {
            await DeleteBlobSafelyAsync(path, "after a concurrent replacement");
            return ContentConflict();
        }
        catch { await DeleteBlobSafelyAsync(path, "after a replacement database failure"); throw; }
        await DeleteBlobSafelyAsync(previousPath, "after replacing its content");
        var dto = mapper.ToDto(stored);
        await AssetLinks.FilterAsync(db, [dto.AssetIds], token);
        return new(StatusCodes.Status200OK, dto);
    }

    public async Task<ApiOperationResult> GetContentAsync(Guid id, bool download, CancellationToken token = default)
    {
        var file = await db.StoredFiles.FirstOrDefaultAsync(item => item.Id == id, token); if (file is null) return new(StatusCodes.Status404NotFound);
        var stream = await storage.OpenAsync(file.BlobPath); var canInline = FileUploadSecurity.CanRenderInline(file.Name, file.MimeType);
        return new(StatusCodes.Status200OK, new DocumentDownload(stream, canInline ? file.MimeType : "application/octet-stream",
            FileUploadSecurity.SafeDownloadName(file.Name), Inline: !download && canInline, Revision: ContentRevision(file)));
    }

    public async Task<ApiOperationResult> DeleteFileAsync(Guid id, CancellationToken token = default)
    {
        var file = await db.StoredFiles.FirstOrDefaultAsync(item => item.Id == id, token); if (file is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(file.OrganizationId, "files", true, file.Id)) return new(StatusCodes.Status403Forbidden);
        db.StoredFiles.Remove(file); await db.SaveChangesAsync(token); await DeleteBlobSafelyAsync(file.BlobPath, "after deleting its metadata");
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> RenameFolderAsync(Guid id, RenameFolderDto dto, CancellationToken token = default)
    {
        var folder = await db.FileFolders.FirstOrDefaultAsync(item => item.Id == id, token); if (folder is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(folder.OrganizationId, "files", true, folder.Id)) return new(StatusCodes.Status403Forbidden);
        if (string.IsNullOrWhiteSpace(dto.Name)) return new(StatusCodes.Status400BadRequest, "Folder name is required.");
        folder.Name = dto.Name.Trim(); await db.SaveChangesAsync(token); return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> MoveFolderAsync(Guid id, MoveFolderDto dto, CancellationToken token = default)
    {
        var folder = await db.FileFolders.FirstOrDefaultAsync(item => item.Id == id, token); if (folder is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(folder.OrganizationId, "files", true, folder.Id)) return new(StatusCodes.Status403Forbidden);
        if (dto.NewParentFolderId == id) return new(StatusCodes.Status400BadRequest, "A folder cannot be moved into itself.");
        if (dto.NewParentFolderId is { } targetId)
        {
            var current = await db.FileFolders.FirstOrDefaultAsync(item => item.Id == targetId && item.OrganizationId == folder.OrganizationId, token);
            if (current is null) return new(StatusCodes.Status400BadRequest, "Target folder does not exist.");
            while (current.ParentFolderId is { } parentId)
            {
                if (parentId == id) return new(StatusCodes.Status400BadRequest, "Cannot move a folder into its own subfolder.");
                current = await db.FileFolders.FirstOrDefaultAsync(item => item.Id == parentId, token);
                if (current is null) break;
            }
        }
        folder.ParentFolderId = dto.NewParentFolderId; await db.SaveChangesAsync(token); return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> RenameFileAsync(Guid id, RenameFileDto dto, CancellationToken token = default)
    {
        var file = await db.StoredFiles.FirstOrDefaultAsync(item => item.Id == id, token); if (file is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(file.OrganizationId, "files", true, file.Id)) return new(StatusCodes.Status403Forbidden);
        if (string.IsNullOrWhiteSpace(dto.Name)) return new(StatusCodes.Status400BadRequest, "File name is required.");
        var name = dto.Name.Trim();
        if (file.MimeType == NetworkProjectFile.ContentType)
        {
            try { name = NetworkProjectFile.ValidateName(name); }
            catch (InvalidDataException ex) { return new(StatusCodes.Status400BadRequest, ex.Message); }
        }
        file.Name = name; await db.SaveChangesAsync(token); return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> MoveFileAsync(Guid id, MoveFileDto dto, CancellationToken token = default)
    {
        var file = await db.StoredFiles.FirstOrDefaultAsync(item => item.Id == id, token); if (file is null) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(file.OrganizationId, "files", true, file.Id)) return new(StatusCodes.Status403Forbidden);
        if (file.MimeType == NetworkProjectFile.ContentType) return new(StatusCodes.Status400BadRequest, "Network projects are stored in the network project library.");
        if (dto.NewFolderId is { } target && !await db.FileFolders.AnyAsync(folder => folder.Id == target && folder.OrganizationId == file.OrganizationId, token))
            return new(StatusCodes.Status400BadRequest, "Target folder does not exist.");
        file.FolderId = dto.NewFolderId; await db.SaveChangesAsync(token); return new(StatusCodes.Status204NoContent);
    }

    private static string ContentRevision(StoredFile file) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(file.BlobPath + "\0" + file.Name)));

    private static ApiOperationResult ContentConflict() =>
        new(StatusCodes.Status409Conflict, "This file changed. Reopen it before editing again.");

    private async Task DeleteBlobSafelyAsync(string path, string reason) { try { await storage.DeleteAsync(path); } catch (Exception ex) { logger.LogWarning(ex, "Unable to remove blob {BlobPath} {Reason}.", path, reason); } }
}
