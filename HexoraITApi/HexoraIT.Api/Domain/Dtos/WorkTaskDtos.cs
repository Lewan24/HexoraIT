using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

// Content is a JPEG for new photos. A null value removes an existing photo.
public record TaskPhotoChange(Guid Id, byte[]? Content);

public record WorkTaskDto(Guid Id, string Title, string Description, Priority Priority, WorkTaskStatus Status,
    string Assignee, DateOnly DueDate, List<string> Tags, DateTime CreatedAt, Guid? ProjectId,
    List<Guid> AssetIds, Guid? CreatedByUserId = null, string? CreatedByName = null, int? SortIndex = null, List<Guid>? PhotoIds = null);

public record CreateWorkTaskDto(
    [Required, StringLength(200)] string Title, [StringLength(100000)] string Description,
    Priority Priority, WorkTaskStatus Status, [StringLength(200)] string Assignee, DateOnly DueDate,
    [Required, StringCollection(100, 100)] List<string> Tags, Guid? ProjectId, [CollectionCount(1000)] List<Guid>? AssetIds = null,
    List<TaskPhotoChange>? PhotoChanges = null);

public record UpdateWorkTaskDto(
    [Required, StringLength(200)] string Title, [StringLength(100000)] string Description,
    Priority Priority, WorkTaskStatus Status, [StringLength(200)] string Assignee, DateOnly DueDate,
    [Required, StringCollection(100, 100)] List<string> Tags, Guid? ProjectId, [CollectionCount(1000)] List<Guid>? AssetIds = null,
    List<TaskPhotoChange>? PhotoChanges = null);

public record UpdateTaskStatusDto([Required, EnumDataType(typeof(WorkTaskStatus))] WorkTaskStatus? Status);
