using System.Globalization;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

public static partial class OrganizationAuditEndpoints
{
    private const string Resource = "audit-history";
    private const string Lifecycle = "audit-lifecycle";
    private const string ArchivedStatus = "archived";
    private const int PageSize = 25;
    private const int MaxRequestBytes = 64 * 1024;

    public static void MapOrganizationAuditEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/organizations/{organizationId:guid}/audit-history")
            .WithTags("Organization audits").RequireAuthorization();
        group.MapGet("", ListAsync);
        group.MapGet("/{auditId:guid}", GetDetailsAsync).Produces<OrganizationAuditDetailsDto>();
        group.MapPost("/{auditId:guid}", CreateAsync).Produces<OrganizationAuditDetailsDto>(StatusCodes.Status201Created);
        group.MapPut("/{auditId:guid}", UpdateDetailsAsync).Produces<OrganizationAuditDetailsDto>();
        group.MapGet("/{auditId:guid}/updates", UpdatesAsync);
        group.MapGet("/{auditId:guid}/attachments/{attachmentId:guid}", DownloadAsync);
        group.MapPost("/{auditId:guid}/updates/{updateId:guid}", AppendAsync)
            .WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes));
    }

    private static async Task<bool> AllowedAsync(Guid id, bool write, ICurrentUserContext user, AppDbContext db, CancellationToken token,
        Guid? auditId = null)
    {
        if (!await user.HasPermissionAsync(id, Resource, write, auditId ?? Guid.Empty)) return false;
        var organization = await db.Organizations.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, token);
        return organization is { IsArchived: false } && !organization.HiddenModules.Contains(Resource);
    }

    private static async Task<IResult> ListAsync(Guid organizationId, int? page, bool? archived, bool? actionable,
        ICurrentUserContext user, AppDbContext db, AuditSessionCache cache, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, false, user, db, token)) return Results.Forbid();
        if (page is < 1 or > 10000) return Results.BadRequest("Invalid page.");

        var membership = await db.UserOrganizations.Where(m => m.OrganizationId == organizationId && m.UserId == user.UserId)
            .Select(m => new { m.CustomRoleId, m.User.SystemRole }).SingleOrDefaultAsync(token);
        if (membership is null) return Results.Forbid();
        var query = db.OrganizationAudits.AsNoTracking().Where(a => a.OrganizationId == organizationId);
        if (membership.SystemRole == SystemRole.Client)
            query = query.Where(a => !db.ClientPermissions.Any(p => p.OrganizationId == organizationId &&
                p.UserId == user.UserId && p.Resource == Resource && p.ResourceId == a.Id && !p.CanRead));
        else if (membership.CustomRoleId is { } roleId)
            query = query.Where(a => !db.RolePermissions.Any(p => p.RoleId == roleId &&
                p.Resource == Resource && p.ResourceId == a.Id && !p.CanRead));
        query = query.Where(a => (a.Status == ArchivedStatus) == (archived == true));
        var ordered = actionable == true
            ? query.Where(a => a.Status == "planned" || a.Status == "in-progress")
                .OrderByDescending(a => a.Status == "in-progress").ThenBy(a => a.AuditDate).ThenBy(a => a.Id)
            : query.OrderByDescending(a => a.AuditDate).ThenByDescending(a => a.Id);
        var audits = await ordered
            .Skip(((page ?? 1) - 1) * PageSize).Take(PageSize + 1)
            .Select(a => new { a.Id, a.Title, a.AuditDate, a.Status, a.Number, a.AuditedOrganization })
            .ToListAsync(token);
        return Results.Ok(new { Items = audits.Take(PageSize), More = audits.Count > PageSize, RepositoryAvailable = cache.Configured });
    }

    private static async Task<IResult> UpdatesAsync(Guid organizationId, Guid auditId, int? page, ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, false, user, db, token, auditId)) return Results.Forbid();
        if (page is < 1 or > 10000) return Results.BadRequest("Invalid page.");
        if (!await db.OrganizationAudits.AnyAsync(a => a.Id == auditId && a.OrganizationId == organizationId, token))
            return Results.NotFound();

        var updates = await db.OrganizationAuditUpdates.AsNoTracking()
            .Where(u => u.AuditId == auditId && u.Audit.OrganizationId == organizationId)
            .OrderByDescending(u => u.CreatedAt).ThenByDescending(u => u.Id)
            .Skip(((page ?? 1) - 1) * PageSize).Take(PageSize + 1)
            .Select(u => new
            {
                u.Id, u.Author, u.CreatedAt, u.Status, u.Note,
                Attachments = u.Attachments.OrderBy(f => f.FileName).ThenBy(f => f.Id)
                    .Select(f => new { f.Id, f.FileName, f.Size }).ToList()
            }).ToListAsync(token);
        return Results.Ok(new { Items = updates.Take(PageSize), More = updates.Count > PageSize });
    }

    private static async Task<IResult> AppendAsync(Guid organizationId, Guid auditId, Guid updateId, HttpRequest request,
        ICurrentUserContext user, AppDbContext db, AuditSessionCache cache, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, true, user, db, token, auditId)) return Results.Forbid();
        if (auditId == Guid.Empty || updateId == Guid.Empty || !request.HasFormContentType)
            return Results.BadRequest("Expected an audit update form.");

        var audit = await db.OrganizationAudits.SingleOrDefaultAsync(a => a.Id == auditId && a.OrganizationId == organizationId, token);
        if (await WasSavedAsync()) return Results.NoContent();

        Dictionary<string, string> form;
        try { form = await ReadLegacyFieldsAsync(request, token); }
        catch (InvalidDataException error) { return Results.BadRequest(error.Message); }

        var title = (form.GetValueOrDefault("title") ?? "").Trim();
        var note = (form.GetValueOrDefault("note") ?? "").Trim();
        var status = form.GetValueOrDefault("status");
        if (status is not ("planned" or "in-progress" or "paused" or "completed" or ArchivedStatus or "cancelled") ||
            note.Length > 4000)
            return Results.BadRequest("Invalid audit status or note.");
        if (form.TryGetValue("revision", out var version) &&
            (!Guid.TryParse(version, out var expectedRevision) || audit?.Revision != expectedRevision))
            return Results.Conflict("The audit changed. Reload it and retry.");
        if (cache.Configured && form.ContainsKey("title")) return Results.BadRequest("Use the audit workspace to create an audit.");
        if ((IsClosed(status) || audit is not null && IsClosed(audit.Status)) &&
            !await user.HasPermissionAsync(organizationId, Lifecycle, true, auditId)) return Results.Forbid();

        if (form.ContainsKey("title"))
        {
            if (status == ArchivedStatus) return Results.BadRequest("Archive an existing audit.");
            if (title.Length is < 1 or > 160 || !DateOnly.TryParseExact(form.GetValueOrDefault("auditDate"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var auditDate))
                return Results.BadRequest("Enter a valid audit title and date.");
            if (audit is not null) return Results.Conflict();
            audit = new OrganizationAudit { Id = auditId, OrganizationId = organizationId, Title = title, AuditDate = auditDate };
            db.OrganizationAudits.Add(audit);
        }
        else if (audit is null) return Results.NotFound();

        var now = DateTime.UtcNow;
        var operation = form.ContainsKey("title") ? "audit_created" :
            audit.Status != status ? (status == ArchivedStatus ? "audit_archived" : "audit_status_changed") : "audit_note_appended";
        if (audit.Status != "completed" && status == "completed") audit.CompletedOn = DateOnly.FromDateTime(now);
        audit.Status = status;
        audit.Revision = Guid.NewGuid();
        audit.UpdatedAt = now;
        audit.CreatedAt ??= now;
        var update = await NewUpdateAsync(audit, updateId, note, now, user, db, token);

        db.OrganizationAuditUpdates.Add(update);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { if (!await WasSavedAsync()) return Results.Conflict("The audit changed. Reload it and retry."); }
        catch (DbUpdateException)
        {
            if (!await WasSavedAsync()) throw;
        }
        request.HttpContext.Items[AuditJournalCapture.Operation] = operation;
        return Results.NoContent();

        Task<bool> WasSavedAsync() => db.OrganizationAuditUpdates.AsNoTracking().AnyAsync(u =>
            u.Id == updateId && u.AuditId == auditId && u.Audit.OrganizationId == organizationId && u.AuthorId == user.UserId, token);
    }

    private static async Task<Dictionary<string, string>> ReadLegacyFieldsAsync(HttpRequest request, CancellationToken token)
    {
        if (!MediaTypeHeaderValue.TryParse(request.ContentType, out var type))
            throw new InvalidDataException("Invalid audit update form.");
        if (type.MediaType.Equals("application/x-www-form-urlencoded", StringComparison.OrdinalIgnoreCase))
        {
            var form = await request.ReadFormAsync(token);
            return form.ToDictionary(field => field.Key, field => field.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        }
        var boundary = HeaderUtilities.RemoveQuotes(type.Boundary).Value;
        if (boundary is null || boundary.Length is 0 or > 128)
            throw new InvalidDataException("Invalid audit update form.");

        var reader = new MultipartReader(boundary, request.Body)
        {
            BodyLengthLimit = 20000, HeadersLengthLimit = 4096, HeadersCountLimit = 8,
        };
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        while (await reader.ReadNextSectionAsync(token) is { } section)
        {
            if (!ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var disposition) ||
                !disposition.DispositionType.Equals("form-data", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Invalid audit update form.");
            if (disposition.FileName.HasValue || disposition.FileNameStar.HasValue)
                throw new InvalidDataException("Use the encrypted audit repository for new attachments.");
            var name = HeaderUtilities.RemoveQuotes(disposition.Name).Value;
            if (name is null || fields.Count >= 8 || fields.ContainsKey(name))
                throw new InvalidDataException("Invalid audit update form.");
            using var field = new StreamReader(section.Body);
            fields.Add(name, await field.ReadToEndAsync(token));
        }
        return fields;
    }

    private static async Task<IResult> DownloadAsync(Guid organizationId, Guid auditId, Guid attachmentId,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await AllowedAsync(organizationId, false, user, db, token, auditId)) return Results.Forbid();
        var file = await db.OrganizationAuditAttachments.AsNoTracking()
            .Where(f => f.Id == attachmentId && f.Update.AuditId == auditId && f.Update.Audit.OrganizationId == organizationId)
            .Select(f => new { f.Content, f.FileName }).SingleOrDefaultAsync(token);

        return file is null ? Results.NotFound() : Results.File(file.Content, "application/octet-stream", file.FileName);
    }
}
