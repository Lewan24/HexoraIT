using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

public record CreateClientReportDto(
    [Required, StringLength(200)] string Title,
    [Required, StringLength(100000)] string Description,
    Priority Priority, List<TaskPhotoChange>? PhotoChanges = null);

public record ClientReportResultDto(Guid Id, string Title, DateTime CreatedAt);

public record SupportCardDto(Guid CaretakerId, [Required, StringLength(100)] string Company,
    [EmailAddress, StringLength(254)] string Email, [Phone, StringLength(40)] string Phone, string? Logo = null);
public record SaveSupportCardDto(SupportCardDto? Card);
public record ClientReportDto(Guid Id, string Title, string Description, Priority Priority,
    WorkTaskStatus Status, DateTime CreatedAt, bool CanEdit, List<Guid> PhotoIds);

public record ClientIncidentInput(
    [Required, StringLength(200)] string Title, [Required, StringLength(100000)] string Description,
    [Required, EnumDataType(typeof(IncidentSeverity))] IncidentSeverity? Severity,
    [Required, StringCollection(30, 200)] List<string> AffectedSystems,
    [Required] DateTimeOffset? OccurredAt, List<TaskPhotoChange>? PhotoChanges = null);

public record ClientIncidentDto(Guid Id, string Title, string Description, IncidentSeverity Severity,
    IncidentStatus Status, DateTime CreatedAt, DateTime OccurredAt, List<string> AffectedSystems,
    bool CanEdit, List<Guid> PhotoIds);
