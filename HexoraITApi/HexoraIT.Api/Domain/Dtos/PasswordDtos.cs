using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

public record PasswordListDto(Guid Id, string Name, string Username, string Category,
    List<string> Tags, DateTime UpdatedAt, PasswordStrength Strength, bool Starred, string Notes, int? SortIndex = null,
    Guid? FolderId = null, DateTime? DeletedAt = null);

public record CreatePasswordDto(
    [Required, StringLength(200)] string Name, [StringLength(500)] string Username,
    [Required(AllowEmptyStrings = true), StringLength(10000)] string Password,
    [StringLength(200)] string Category, [Required, StringCollection(100, 100)] List<string> Tags,
    [StringLength(100000)] string Notes, Guid? FolderId = null);

public record UpdatePasswordDto(
    [Required, StringLength(200)] string Name, [StringLength(500)] string Username,
    [StringLength(10000)] string? Password, [StringLength(200)] string Category,
    [Required, StringCollection(100, 100)] List<string> Tags, [StringLength(100000)] string Notes,
    Guid? FolderId = null, bool SetFolder = false);

public sealed record ImportPasswordDto(string Name, string Username, string Password, string Category,
    Guid? ReplaceId, DateTime? ExpectedUpdatedAt, int? ExpectedTitleCount = null,
    Guid? FolderId = null, List<string>? FolderPath = null);

public sealed record PasswordFolderDto(Guid Id, string Name, Guid? ParentId);
public sealed record CreatePasswordFolderDto([Required, StringLength(200)] string Name, Guid? ParentId);
public sealed record RenamePasswordFolderDto([Required, StringLength(200)] string Name);
public sealed record MovePasswordDto(Guid? FolderId);

public sealed record PasswordImportConflictDto(string Message, List<int> EntryIndices);
