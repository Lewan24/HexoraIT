using HexoraITApi.Domain.Dtos;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

public static partial class OrganizationAuditEndpoints
{
    private static async Task<IResult> GetDetailsAsync(Guid organizationId, Guid auditId,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, false, user, db, token, auditId)) return Results.Forbid();
        var audit = await db.OrganizationAudits.AsNoTracking().SingleOrDefaultAsync(
            a => a.OrganizationId == organizationId && a.Id == auditId, token);
        return audit is null ? Results.NotFound() : Results.Ok(ToDetails(audit));
    }

    private static async Task<IResult> CreateAsync(Guid organizationId, Guid auditId, SaveOrganizationAuditDto input,
        ICurrentUserContext user, AppDbContext db, AuditKeys keys, AuditSessionCache cache, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, true, user, db, token)) return Results.Forbid();
        if (auditId == Guid.Empty || !Valid(input) || IsClosed(input.Status!))
            return Results.BadRequest("Enter valid audit details and an open status.");

        var existing = await db.OrganizationAudits.AsNoTracking().SingleOrDefaultAsync(
            a => a.OrganizationId == organizationId && a.Id == auditId, token);
        if (existing is not null)
        {
            if (existing.CreatedById != user.UserId || !await AllowedAsync(organizationId, false, user, db, token, auditId))
                return Results.Conflict();
            return Results.Ok(ToDetails(existing));
        }

        if (cache.Configured && (!AuditKeys.ValidPassword(input.AuditPassword) ||
            input.AuditPassword != input.PasswordConfirmation || !input.UnderstandsPasswordLoss))
            return Results.BadRequest("Confirm an audit password of 16 to 1024 characters and acknowledge password loss.");
        if (input.AuditPassword is not null && !cache.Configured)
            return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        if (cache.Configured)
        {
            try
            {
                if (!await cache.PermitUnlockAsync(organizationId, user.UserId))
                    return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            }
            catch (StackExchange.Redis.RedisException) { return Results.StatusCode(StatusCodes.Status503ServiceUnavailable); }
        }
        var now = DateTime.UtcNow;
        var audit = new OrganizationAudit
        {
            Id = auditId, OrganizationId = organizationId, CreatedAt = now, CreatedById = user.UserId
        };
        ApplyDetails(audit, input, now);
        audit.Updates.Add(await NewUpdateAsync(audit, Guid.NewGuid(), "", now, user, db, token));
        db.OrganizationAudits.Add(audit);
        if (cache.Configured)
        {
            using var permit = AuditKeys.TryBeginDerivation();
            if (permit is null) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            db.AuditKeys.Add(keys.Create(audit.Id, input.AuditPassword!));
        }
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateException)
        {
            if (!await db.OrganizationAudits.AnyAsync(a => a.Id == auditId && a.OrganizationId == organizationId, token)) throw;
            return Results.Conflict();
        }
        return Results.Created($"/api/organizations/{organizationId}/audit-history/{auditId}", ToDetails(audit));
    }

    private static async Task<IResult> UpdateDetailsAsync(Guid organizationId, Guid auditId, SaveOrganizationAuditDto input,
        ICurrentUserContext user, AppDbContext db, HttpContext context, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, true, user, db, token, auditId)) return Results.Forbid();
        var audit = await db.OrganizationAudits.SingleOrDefaultAsync(
            a => a.OrganizationId == organizationId && a.Id == auditId, token);
        if (audit is null) return Results.NotFound();
        if (!Valid(input)) return Results.BadRequest("Enter valid audit details and dates.");
        if ((IsClosed(audit.Status) || IsClosed(input.Status!)) &&
            !await user.HasPermissionAsync(organizationId, Lifecycle, true, auditId)) return Results.Forbid();
        if (input.Revision != audit.Revision) return Results.Conflict("The audit changed. Reload it and retry.");

        var now = DateTime.UtcNow;
        var statusChanged = audit.Status != input.Status;
        ApplyDetails(audit, input, now);
        if (statusChanged)
            db.OrganizationAuditUpdates.Add(await NewUpdateAsync(audit, Guid.NewGuid(), "", now, user, db, token));
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict("The audit changed. Reload it and retry."); }
        if (statusChanged) context.Items[AuditJournalCapture.Operation] = input.Status == ArchivedStatus ? "audit_archived" : "audit_status_changed";
        return Results.Ok(ToDetails(audit));
    }

    private static bool Valid(SaveOrganizationAuditDto input) =>
        input.Title?.Trim().Length is > 0 and <= 160 && input.AuditDate != default &&
        input.Status is "planned" or "in-progress" or "paused" or "completed" or ArchivedStatus or "cancelled" &&
        input.Number?.Length is null or <= 100 && input.AuditedOrganization?.Length is null or <= 200 &&
        input.AuditType?.Length is null or <= 100 && input.ResponsiblePerson?.Length is null or <= 200 &&
        input.Scope?.Length is null or <= 4000 && input.Description?.Length is null or <= 4000 &&
        input.Notes?.Length is null or <= 4000 &&
        !(input.PlannedCompletionOn < input.StartedOn) && !(input.CompletedOn < input.StartedOn);

    private static bool IsClosed(string status) => status is "completed" or ArchivedStatus or "cancelled";

    private static void ApplyDetails(OrganizationAudit audit, SaveOrganizationAuditDto input, DateTime now)
    {
        audit.Title = input.Title!.Trim();
        audit.AuditDate = input.AuditDate;
        audit.Status = input.Status!;
        audit.Number = input.Number?.Trim() ?? "";
        audit.AuditedOrganization = input.AuditedOrganization?.Trim() ?? "";
        audit.AuditType = input.AuditType?.Trim() ?? "";
        audit.Scope = input.Scope?.Trim() ?? "";
        audit.Description = input.Description?.Trim() ?? "";
        audit.ResponsiblePerson = input.ResponsiblePerson?.Trim() ?? "";
        audit.Notes = input.Notes?.Trim() ?? "";
        audit.StartedOn = input.StartedOn;
        audit.PlannedCompletionOn = input.PlannedCompletionOn;
        audit.CompletedOn = input.CompletedOn;
        audit.UpdatedAt = now;
        audit.Revision = Guid.NewGuid();
    }

    private static async Task<OrganizationAuditUpdate> NewUpdateAsync(OrganizationAudit audit, Guid id, string note,
        DateTime now, ICurrentUserContext user, AppDbContext db, CancellationToken token) =>
        new()
        {
            Id = id, Audit = audit, Status = audit.Status, Note = note, CreatedAt = now, AuthorId = user.UserId,
            Author = await db.Users.Where(u => u.Id == user.UserId).Select(u => u.DisplayName).SingleAsync(token)
        };

    private static OrganizationAuditDetailsDto ToDetails(OrganizationAudit a) =>
        new(a.Id, a.Title, a.AuditDate, a.Status, a.Number, a.AuditedOrganization, a.AuditType, a.Scope,
            a.Description, a.ResponsiblePerson, a.Notes, a.StartedOn, a.PlannedCompletionOn, a.CompletedOn,
            a.CreatedAt, a.UpdatedAt, a.Revision);
}
