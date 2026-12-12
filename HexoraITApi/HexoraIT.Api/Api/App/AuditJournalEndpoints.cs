using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

internal static class AuditJournalEndpoints
{
    internal static void MapAuditJournalEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/organizations/{orgId:guid}/audit-history/{auditId:guid}/activity")
            .WithTags("Audit activity").RequireAuthorization();
        group.MapGet("", ListAsync);
        group.MapGet("/verify", VerifyAsync).Produces<AuditChainCheck>();
    }

    private static async Task<IResult> ListAsync(Guid orgId, Guid auditId, long? before, string? operation,
        string? outcome, ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await CanReadAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        if (before is <= 0 || operation?.Length > 80 || outcome?.Length > 50) return Results.BadRequest();
        var query = db.AuditActivityEntries.AsNoTracking().Where(e => e.AuditId == auditId);
        if (before.HasValue) query = query.Where(e => e.Sequence < before.Value);
        if (!string.IsNullOrWhiteSpace(operation)) query = query.Where(e => e.Operation == operation);
        if (!string.IsNullOrWhiteSpace(outcome)) query = query.Where(e => e.Outcome == outcome);
        var rows = await query.OrderByDescending(e => e.Sequence).Take(51).ToArrayAsync(token);
        var ids = rows.Select(e => e.ActorId).OfType<Guid>().Distinct().ToArray();
        var actors = await db.Users.Where(u => ids.Contains(u.Id)).Select(u => new { u.Id, u.DisplayName })
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName, token);
        return Results.Ok(new
        {
            Items = rows.Take(50).Select(e => new
            {
                e.Sequence, e.At, e.ActorId, Actor = e.ActorId.HasValue ? actors.GetValueOrDefault(e.ActorId.Value) : null,
                e.ResourceId, e.PublicLinkId, e.Operation, e.Outcome, e.StatusCode, Hash = Convert.ToHexString(e.Hash),
            }),
            Next = rows.Length > 50 ? rows[49].Sequence : (long?)null,
        });
    }

    private static async Task<IResult> VerifyAsync(Guid orgId, Guid auditId, ICurrentUserContext user, AppDbContext db,
        AuditJournal journal, CancellationToken token)
    {
        if (!await CanReadAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        return Results.Ok(await journal.VerifyAsync(auditId, token));
    }

    private static async Task<bool> CanReadAsync(Guid orgId, Guid auditId, ICurrentUserContext user, AppDbContext db,
        CancellationToken token)
    {
        if (!await user.HasPermissionAsync(orgId, "audit-history", false, auditId) ||
            !await user.HasPermissionAsync(orgId, "audit-activity", false, auditId)) return false;
        var org = await db.Organizations.AsNoTracking().SingleOrDefaultAsync(o => o.Id == orgId, token);
        return org is { IsArchived: false } && !org.HiddenModules.Contains("audit-history") &&
            await db.OrganizationAudits.AnyAsync(a => a.Id == auditId && a.OrganizationId == orgId, token);
    }
}
