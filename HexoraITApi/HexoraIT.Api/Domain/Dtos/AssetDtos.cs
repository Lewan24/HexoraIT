using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

public record AssetDto(Guid Id, string Name, AssetType Type, AssetStatus Status, string Location,
    string Owner, string Ip, DateTime UpdatedAt, bool Starred, List<string> Tags, string Notes, string? Serial, int? SortIndex = null,
    string TechnicalOwner = "", AssetCriticality Criticality = AssetCriticality.Unspecified);

public record CreateAssetDto(
    [Required, StringLength(200)] string Name, AssetType Type, AssetStatus Status,
    [StringLength(500)] string Location, [StringLength(200)] string Owner, [StringLength(45)] string Ip,
    [Required, StringCollection(100, 100)] List<string> Tags,
    [StringLength(100000)] string Notes, [StringLength(200)] string? Serial,
    [StringLength(200)] string? TechnicalOwner = null, AssetCriticality? Criticality = null);

public record UpdateAssetDto(
    [Required, StringLength(200)] string Name, AssetType Type, AssetStatus Status,
    [StringLength(500)] string Location, [StringLength(200)] string Owner, [StringLength(45)] string Ip,
    [Required, StringCollection(100, 100)] List<string> Tags,
    [StringLength(100000)] string Notes, [StringLength(200)] string? Serial,
    [StringLength(200)] string? TechnicalOwner = null, AssetCriticality? Criticality = null);

public record AssetRelationDto(Guid Id, Guid SourceId, Guid TargetId, string Kind);
public record CreateAssetRelationDto(Guid TargetId, [Required, StringLength(32)] string Kind);

public record AssetFieldChange(string Field, string? OldValue, string? NewValue);
public record AssetHistoryItem(Guid Id, DateTime OccurredAt, string? ActorName, string Action,
    string[] ChangedFields, AssetFieldChange[] Changes, string? OperationNumber, string? OperationStatus);
public record AssetHistoryPage(int Page, bool HasMore, DateTime ActivitySince, List<AssetHistoryItem> Items);
