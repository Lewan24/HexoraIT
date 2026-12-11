using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace HexoraITApi.Application;

public sealed partial class PasswordVaultService
{
    public const int TrashRetentionDays = 7;

    public async Task<ApiOperationResult> GetFoldersAsync(Guid organizationId, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "passwords")) return new(StatusCodes.Status403Forbidden);
        var folders = await Folders(organizationId).AsNoTracking().OrderBy(folder => folder.Name).ToListAsync(token);
        if (!await userContext.HasPermissionAsync(organizationId, "passwords", resourceId: Guid.Empty))
        {
            var cutoff = DateTime.UtcNow.AddDays(-TrashRetentionDays);
            var roots = await db.Passwords.IgnoreQueryFilters(["ActivePasswords"])
                .Where(item => item.OrganizationId == organizationId && item.FolderId != null &&
                    (item.DeletedAt == null || item.DeletedAt > cutoff))
                .Select(item => item.FolderId!.Value).Distinct().ToListAsync(token);
            var parents = folders.ToDictionary(folder => folder.Id, folder => folder.ParentId);
            var visible = new HashSet<Guid>();
            foreach (var root in roots)
                for (Guid? id = root; id is { } current && parents.ContainsKey(current) && visible.Add(current); id = parents[current]) { }
            folders = folders.Where(folder => visible.Contains(folder.Id)).ToList();
        }
        return new(StatusCodes.Status200OK, folders.Select(ToFolderDto).ToList());
    }

    public async Task<ApiOperationResult> CreateFolderAsync(Guid organizationId, CreatePasswordFolderDto dto, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "passwords", write: true)) return new(StatusCodes.Status403Forbidden);
        if (!ValidFolderName(dto.Name)) return new(StatusCodes.Status400BadRequest, "Invalid password folder name.");
        await using var transaction = await LockTitleWritesAsync(organizationId, token);
        if (!await FolderExistsAsync(organizationId, dto.ParentId, token)) return InvalidFolder();
        var names = await Folders(organizationId).Where(folder => folder.ParentId == dto.ParentId).Select(folder => folder.Name).ToListAsync(token);
        if (names.Any(name => SameFolderName(name, dto.Name))) return FolderNameConflict();
        var created = new PasswordFolder { OrganizationId = organizationId, Name = dto.Name.Trim(), ParentId = dto.ParentId };
        db.PasswordFolders.Add(created);
        await SaveVaultAsync(transaction, token);
        return new(StatusCodes.Status200OK, ToFolderDto(created));
    }

    public async Task<ApiOperationResult> RenameFolderAsync(Guid organizationId, Guid id, RenamePasswordFolderDto dto, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "passwords", write: true)) return new(StatusCodes.Status403Forbidden);
        if (!ValidFolderName(dto.Name)) return new(StatusCodes.Status400BadRequest, "Invalid password folder name.");
        await using var transaction = await LockTitleWritesAsync(organizationId, token);
        var folder = await Folders(organizationId).FirstOrDefaultAsync(folder => folder.Id == id, token);
        if (folder is null) return new(StatusCodes.Status404NotFound);
        var siblings = await Folders(organizationId).Where(other => other.Id != id && other.ParentId == folder.ParentId)
            .Select(other => other.Name).ToListAsync(token);
        if (siblings.Any(name => SameFolderName(name, dto.Name))) return FolderNameConflict();
        folder.Name = dto.Name.Trim();
        await SaveVaultAsync(transaction, token);
        return new(StatusCodes.Status200OK, ToFolderDto(folder));
    }

    public async Task<ApiOperationResult> DeleteFolderAsync(Guid organizationId, Guid id, Guid? destinationId, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "passwords", write: true)) return new(StatusCodes.Status403Forbidden);
        await using var transaction = await LockTitleWritesAsync(organizationId, token);
        var folders = await Folders(organizationId).ToDictionaryAsync(folder => folder.Id, token);
        if (!folders.TryGetValue(id, out var deleted)) return new(StatusCodes.Status404NotFound);
        if (!ValidFolderDestination(folders, id, destinationId)) return InvalidFolder();

        var entries = await db.Passwords.IgnoreQueryFilters()
            .Where(item => item.OrganizationId == organizationId && item.FolderId == id)
            .ToListAsync(token);
        var writable = await userContext.GetWritableResourceIdsAsync(organizationId, "passwords", entries.Select(item => item.Id).ToArray(), token);
        if (entries.Count != writable.Count) return new(StatusCodes.Status403Forbidden);
        foreach (var entry in entries) entry.FolderId = destinationId;

        var names = folders.Values.Where(folder => folder.Id != id && folder.ParentId == destinationId)
            .Select(folder => ImportTitle(folder.Name)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var child in folders.Values.Where(folder => folder.ParentId == id).OrderBy(folder => folder.Id))
        {
            child.ParentId = destinationId;
            var original = child.Name;
            for (var number = 2; !names.Add(ImportTitle(child.Name)); number++)
            {
                var suffix = $" ({number})";
                child.Name = original[..Math.Min(original.Length, 200 - suffix.Length)] + suffix;
            }
        }
        db.PasswordFolders.Remove(deleted);
        try { await SaveVaultAsync(transaction, token); }
        catch (DbUpdateConcurrencyException) { return VaultChanged(); }
        return new(StatusCodes.Status204NoContent);
    }

    public async Task<ApiOperationResult> MoveFolderAsync(Guid organizationId, Guid id, Guid? destinationId, CancellationToken token = default)
    {
        if (!await userContext.HasPermissionAsync(organizationId, "passwords", write: true)) return new(StatusCodes.Status403Forbidden);
        await using var transaction = await LockTitleWritesAsync(organizationId, token);
        var folders = await Folders(organizationId).ToDictionaryAsync(folder => folder.Id, token);
        if (!folders.TryGetValue(id, out var item)) return new(StatusCodes.Status404NotFound);
        if (!ValidFolderDestination(folders, id, destinationId)) return InvalidFolder();
        if (item.ParentId == destinationId) return new(StatusCodes.Status200OK, ToFolderDto(item));
        if (folders.Values.Any(folder => folder.ParentId == destinationId && SameFolderName(folder.Name, item.Name)))
            return FolderNameConflict();
        item.ParentId = destinationId;
        try { await SaveVaultAsync(transaction, token); }
        catch (DbUpdateConcurrencyException) { return VaultChanged(); }
        return new(StatusCodes.Status200OK, ToFolderDto(item));
    }

    public async Task<ApiOperationResult> MovePasswordAsync(Guid id, Guid? destinationId, CancellationToken token = default)
    {
        var organization = await db.Passwords.Where(item => item.Id == id)
            .Select(item => (Guid?)item.OrganizationId).FirstOrDefaultAsync(token);
        if (organization is not { } org) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(org, "passwords", true, id)) return new(StatusCodes.Status403Forbidden);
        await using var transaction = await LockTitleWritesAsync(org, token);
        var item = await db.Passwords.FirstOrDefaultAsync(entry => entry.OrganizationId == org && entry.Id == id, token);
        if (item is null) return new(StatusCodes.Status404NotFound);
        if (item.FolderId == destinationId) return new(StatusCodes.Status200OK, mapper.ToDto(item));
        if (destinationId is not null && !await userContext.HasPermissionAsync(org, "passwords", resourceId: Guid.Empty))
            return new(StatusCodes.Status403Forbidden);
        if (!await FolderExistsAsync(org, destinationId, token)) return InvalidFolder();
        item.FolderId = destinationId;
        item.UpdatedAt = DateTime.UtcNow;
        try { await SaveVaultAsync(transaction, token); }
        catch (DbUpdateConcurrencyException) { return VaultChanged(); }
        return new(StatusCodes.Status200OK, mapper.ToDto(item));
    }

    private static bool ValidFolderDestination(IReadOnlyDictionary<Guid, PasswordFolder> folders, Guid id, Guid? destinationId)
    {
        var visited = new HashSet<Guid>();
        for (var ancestor = destinationId; ancestor is { } current;)
        {
            if (current == id || !visited.Add(current) || !folders.TryGetValue(current, out var folder)) return false;
            ancestor = folder.ParentId;
        }
        return true;
    }

    public async Task<ApiOperationResult> GetTrashAsync(Guid organizationId, PaginationParameters? pagination, CancellationToken token = default)
    {
        if (!Pagination.TryResolve(pagination, out var window)) return new(StatusCodes.Status400BadRequest, "Both page and pageSize must be supplied together.");
        if (!await userContext.HasPermissionAsync(organizationId, "passwords")) return new(StatusCodes.Status403Forbidden);
        var query = RestorablePasswords().Where(item => item.OrganizationId == organizationId);
        var total = await query.CountAsync(token);
        var items = await mapper.Project(query.OrderByDescending(item => item.DeletedAt).ThenBy(item => item.Id)
            .Skip(window.Offset).Take(window.PageSize)).ToListAsync(token);
        return new(StatusCodes.Status200OK, items, Pagination: new PaginationMetadata(total, window));
    }

    public async Task<ApiOperationResult> RestoreAsync(Guid id, CancellationToken token = default)
    {
        var organization = await RestorablePasswords().Where(item => item.Id == id)
            .Select(item => (Guid?)item.OrganizationId).FirstOrDefaultAsync(token);
        if (organization is not { } org) return new(StatusCodes.Status404NotFound);
        if (!await userContext.HasPermissionAsync(org, "passwords", true, id)) return new(StatusCodes.Status403Forbidden);
        await using var transaction = await LockTitleWritesAsync(org, token);
        var item = await RestorablePasswords().FirstOrDefaultAsync(entry => entry.OrganizationId == org && entry.Id == id, token);
        if (item is null) return new(StatusCodes.Status404NotFound);
        item.DeletedAt = null;
        item.UpdatedAt = DateTime.UtcNow;
        try { await SaveVaultAsync(transaction, token); }
        catch (DbUpdateConcurrencyException) { return VaultChanged(); }
        return new(StatusCodes.Status200OK, mapper.ToDto(item));
    }

    private IQueryable<PasswordEntry> RestorablePasswords()
    {
        var cutoff = DateTime.UtcNow.AddDays(-TrashRetentionDays);
        return db.Passwords.IgnoreQueryFilters(["ActivePasswords"]).Where(item => item.DeletedAt > cutoff);
    }

    private IQueryable<PasswordFolder> Folders(Guid org) => db.PasswordFolders.Where(folder => folder.OrganizationId == org);
    private Task<bool> FolderExistsAsync(Guid org, Guid? id, CancellationToken token) =>
        id is null ? Task.FromResult(true) : Folders(org).AnyAsync(folder => folder.Id == id, token);

    private async Task SaveVaultAsync(IDbContextTransaction? transaction, CancellationToken token)
    {
        await db.SaveChangesAsync(token);
        if (transaction is not null) await transaction.CommitAsync(token);
    }

    internal static bool ValidFolderName(string? name) =>
        name is { Length: <= 200 } && !string.IsNullOrWhiteSpace(name) && !name.Any(char.IsControl);
    private static bool SameFolderName(string a, string b) =>
        StringComparer.OrdinalIgnoreCase.Equals(ImportTitle(a), ImportTitle(b));
    private static PasswordFolderDto ToFolderDto(PasswordFolder folder) => new(folder.Id, folder.Name, folder.ParentId);
    private static ApiOperationResult InvalidFolder() => new(StatusCodes.Status400BadRequest, "Invalid password folder destination.");
    private static ApiOperationResult FolderNameConflict() => new(StatusCodes.Status409Conflict, "A password folder with this name already exists here.");
    private static ApiOperationResult VaultChanged() => new(StatusCodes.Status409Conflict, "Password vault changed while saving. Refresh and try again.");
}
