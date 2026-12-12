namespace HexoraITApi.Domain.Dtos;

public sealed record OrganizationAuditDetailsDto(
    Guid Id, string Title, DateOnly AuditDate, string Status, string Number, string AuditedOrganization,
    string AuditType, string Scope, string Description, string ResponsiblePerson, string Notes,
    DateOnly? StartedOn, DateOnly? PlannedCompletionOn, DateOnly? CompletedOn, DateTime? CreatedAt,
    DateTime? UpdatedAt, Guid Revision);

public sealed record SaveOrganizationAuditDto(
    string? Title, DateOnly AuditDate, string? Status, string? Number, string? AuditedOrganization,
    string? AuditType, string? Scope, string? Description, string? ResponsiblePerson, string? Notes,
    DateOnly? StartedOn, DateOnly? PlannedCompletionOn, DateOnly? CompletedOn, Guid? Revision,
    string? AuditPassword = null, string? PasswordConfirmation = null, bool UnderstandsPasswordLoss = false);
