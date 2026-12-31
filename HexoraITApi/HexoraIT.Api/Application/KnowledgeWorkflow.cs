using System.Text.Json;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed partial class KnowledgeService
{
    internal static bool ValidSteps(List<ProcedureStep>? steps) => steps is { Count: <= 100 } &&
        steps.All(s => s is not null && !string.IsNullOrWhiteSpace(s.Instruction) && s.Instruction.Length <= 500 &&
            s.Responsible is { Length: <= 150 });

    internal static bool ValidRecord(KnowledgeRecord entry)
    {
        try
        {
            var data = Snapshot(entry);
            var confirmations = Confirmations(entry);
            return entry.Kind is "baseline" or "version" or "verified" or "run" &&
                entry.Version > 0 && entry.Reason.Length <= 500 && data is not null &&
                data.Title is { Length: > 0 and <= 200 } && data.Category is { Length: <= 200 } &&
                data.Content is { Length: <= 100000 } && data.Tags is { Count: <= 100 } &&
                data.Tags.All(t => t is { Length: <= 100 }) && ValidSteps(data.Steps) &&
                data.State is "published" or "draft" or "pending" or "retired" &&
                confirmations is not null && confirmations.Count == entry.CompletedSteps &&
                confirmations.All(c => c?.Actor != null) &&
                entry.CompletedSteps <= (entry.Kind == "run" ? data.Steps.Count : 0);
        }
        catch (JsonException) { return false; }
    }

    private static bool Configure(KnowledgeArticle item, ArticleSettings? settings)
    {
        if (settings is null) return true;
        if (settings.Owner is not { Length: <= 200 } || settings.Reason is not { Length: <= 500 } ||
            settings.ReviewDays is < 1 or > 3650 || !ValidSteps(settings.Steps)) return false;
        item.Owner = settings.Owner.Trim();
        item.Steps = settings.Steps.Select(s => s with { Responsible = s.Responsible.Trim() }).ToList();
        item.ReviewDays = settings.ReviewDays;
        item.NextReview = settings.NextReview ?? (item.ReviewDays is int days
            ? DateOnly.FromDateTime(item.VerifiedAt ?? DateTime.UtcNow).AddDays(days) : null);
        return true;
    }

    private Task<string> ActorAsync(CancellationToken token) => db.Users.Where(u => u.Id == userContext.UserId)
        .Select(u => u.DisplayName).SingleAsync(token);

    private async Task RecordAsync(KnowledgeArticle a, string kind, string reason, CancellationToken token)
    {
        var snapshot = new ArticleSnapshot(a.Title, a.Category, a.Content, a.Tags, a.Steps, a.State);
        db.Add(new KnowledgeRecord
        {
            ArticleId = a.Id, Kind = kind, Version = a.Version, Reason = reason,
            Actor = kind == "baseline" ? "" : await ActorAsync(token),
            At = kind == "baseline" ? a.UpdatedAt : DateTime.UtcNow,
            Snapshot = JsonSerializer.Serialize(snapshot)
        });
    }

    private async Task EnsureBaselineAsync(KnowledgeArticle a, CancellationToken token)
    {
        if (!await db.Set<KnowledgeRecord>().AnyAsync(r => r.ArticleId == a.Id && r.Version == a.Version &&
            (r.Kind == "version" || r.Kind == "baseline"), token))
            await RecordAsync(a, "baseline", "", token);
    }

    private async Task<ApiOperationResult> SaveAsync(CancellationToken token)
    {
        try { await db.SaveChangesAsync(token); return new(204); }
        catch (DbUpdateConcurrencyException) { return new(409); }
    }

    private async Task<ApiOperationResult> ReviseAsync(KnowledgeArticle a, string reason, CancellationToken token)
    {
        a.Version++;
        a.ChangeToken = Guid.NewGuid();
        a.UpdatedAt = DateTime.UtcNow;
        await RecordAsync(a, "version", reason, token);
        return await SaveAsync(token);
    }

    private static ArticleSnapshot Snapshot(KnowledgeRecord r) => JsonSerializer.Deserialize<ArticleSnapshot>(r.Snapshot)!;
    private static List<StepConfirmation> Confirmations(KnowledgeRecord r) =>
        JsonSerializer.Deserialize<List<StepConfirmation>>(r.Confirmations)!;

    public async Task<ApiOperationResult> HistoryAsync(Guid id, int page, CancellationToken token)
    {
        if (page is < 1 or > 1000000) return new(400);
        var a = await db.KnowledgeArticles.FirstOrDefaultAsync(x => x.Id == id, token);
        if (a is null) return new(404);
        if (!await userContext.HasPermissionAsync(a.OrganizationId, "knowledge", true, id)) return new(403);
        var records = await db.Set<KnowledgeRecord>().Where(r => r.ArticleId == id)
            .OrderByDescending(r => r.At).ThenByDescending(r => r.Id).Skip((page - 1) * 10).Take(10).ToListAsync(token);
        return new(200, records.Select(r => new ArticleRecordDto(r.Id, r.Version, r.Kind, r.Actor, r.At, r.Reason,
            Snapshot(r), Confirmations(r))).ToList());
    }

    public async Task<ApiOperationResult> CommandAsync(Guid id, ArticleCommand command, CancellationToken token)
    {
        var a = await db.KnowledgeArticles.FirstOrDefaultAsync(x => x.Id == id, token);
        if (a is null) return new(404);
        if (!await userContext.HasPermissionAsync(a.OrganizationId, "knowledge", true, id)) return new(403);
        if (command.Reason?.Length > 500) return new(400);
        if (command.ChangeToken != a.ChangeToken && command.Action != "confirm") return new(409);
        var reason = command.Reason?.Trim() ?? "";
        var record = command.RecordId is Guid recordId
            ? await db.Set<KnowledgeRecord>().FirstOrDefaultAsync(r => r.ArticleId == id && r.Id == recordId, token) : null;
        switch (command.Action)
        {
            case "confirm" when record?.Kind == "run":
                if (record.CompletedSteps != command.Step || record.CompletedSteps >= Snapshot(record).Steps.Count) return new(409);
                var confirmations = Confirmations(record);
                confirmations.Add(new(await ActorAsync(token), DateTime.UtcNow));
                record.Confirmations = JsonSerializer.Serialize(confirmations);
                record.CompletedSteps++;
                return await SaveAsync(token);
            case "start" when a.State == "published" && a.Steps.Count > 0:
                await RecordAsync(a, "run", reason, token);
                return await SaveAsync(token);
            case "verify" when a.State == "published":
                a.VerifiedAt = DateTime.UtcNow;
                a.NextReview = a.ReviewDays is int days ? DateOnly.FromDateTime(a.VerifiedAt.Value).AddDays(days) : null;
                a.RequiresReview = false;
                a.ChangeToken = Guid.NewGuid();
                await RecordAsync(a, "verified", reason, token);
                return await SaveAsync(token);
            case "restore" when record?.Kind is "version" or "baseline":
                if (reason.Length == 0) return new(400);
                await EnsureBaselineAsync(a, token);
                var old = Snapshot(record);
                (a.Title, a.Category, a.Content, a.Tags, a.Steps) = (old.Title, old.Category, old.Content, old.Tags, old.Steps);
                a.State = "draft";
                break;
            case "submit" when a.State == "draft":
            case "publish" when a.State == "pending":
            case "retire" when a.State == "published":
            case "draft" when a.State is "retired" or "pending":
                await EnsureBaselineAsync(a, token);
                a.State = command.Action switch
                {
                    "submit" => "pending", "publish" => "published", "retire" => "retired", _ => "draft"
                };
                if (a.State == "published")
                {
                    a.VerifiedAt = DateTime.UtcNow;
                    a.RequiresReview = false;
                }
                break;
            default: return new(400);
        }
        return await ReviseAsync(a, reason, token);
    }
}
