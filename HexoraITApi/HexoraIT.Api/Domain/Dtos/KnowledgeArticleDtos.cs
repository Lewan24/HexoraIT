using HexoraITApi.Domain.Entities;
using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

public record KnowledgeArticleDto(Guid Id, string Title, string Category, string Content, List<string> Tags, DateTime UpdatedAt, bool Starred, List<Guid> AssetIds, int? SortIndex = null,
    string Owner = "", string State = "published", int? ReviewDays = null, DateOnly? NextReview = null,
    DateTime? VerifiedAt = null, bool RequiresReview = false, int Version = 1, Guid ChangeToken = default,
    List<ProcedureStep>? Steps = null);
public record CreateKnowledgeArticleDto(
    [Required, StringLength(200)] string Title, [StringLength(200)] string Category,
    [Required(AllowEmptyStrings = true), StringLength(100000)] string Content,
    [Required, StringCollection(100, 100)] List<string> Tags, [CollectionCount(1000)] List<Guid>? AssetIds = null,
    ArticleSettings? Settings = null);
public record UpdateKnowledgeArticleDto(
    [Required, StringLength(200)] string Title, [StringLength(200)] string Category,
    [Required(AllowEmptyStrings = true), StringLength(100000)] string Content,
    [Required, StringCollection(100, 100)] List<string> Tags, [CollectionCount(1000)] List<Guid>? AssetIds = null,
    ArticleSettings? Settings = null);

public record ArticleSettings(string Owner, int? ReviewDays, DateOnly? NextReview, List<ProcedureStep> Steps,
    string Reason, Guid ChangeToken = default, bool Draft = false);
public record ArticleCommand(string Action, Guid ChangeToken, Guid? RecordId = null, int? Step = null, string? Reason = null);
public record ArticleSnapshot(string Title, string Category, string Content, List<string> Tags, List<ProcedureStep> Steps, string State);
public record StepConfirmation(string Actor, DateTime At);
public record ArticleRecordDto(Guid Id, int Version, string Kind, string Actor, DateTime At, string Reason,
    ArticleSnapshot Snapshot, List<StepConfirmation> Confirmations);
