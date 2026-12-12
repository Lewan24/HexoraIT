using System.Security.Cryptography;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;
using StackExchange.Redis;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private const string Files = "audit-files";
    private const string History = "audit-history";

    internal static void MapAuditRepositoryEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/organizations/{orgId:guid}/audit-history/{auditId:guid}/repository")
            .WithTags("Audit repository").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            try
            {
                var result = await next(context);
                var http = context.HttpContext;
                if (result is ForbidHttpResult && AuditSessions.TryLogin(http, out var login) &&
                    Guid.TryParse(http.Request.RouteValues["auditId"]?.ToString(), out var id))
                {
                    var user = http.RequestServices.GetRequiredService<ICurrentUserContext>();
                    var sessions = http.RequestServices.GetRequiredService<AuditSessions>();
                    await sessions.LockAsync(id, user.UserId, login, http.RequestAborted);
                }
                return result;
            }
            catch (RedisException) { return Results.StatusCode(StatusCodes.Status503ServiceUnavailable); }
            catch (Exception error) when (error is InvalidDataException or FormatException or System.Text.Json.JsonException)
            {
                return Results.BadRequest("Invalid audit repository request.");
            }
        });
        group.MapGet("/state", GetStateAsync);
        group.MapPost("/initialize", InitializeAsync);
        group.MapPost("/unlock", UnlockAsync).Produces<AuditSessionResult>();
        group.MapPost("/extend", ExtendAsync).Produces<AuditSessionResult>();
        group.MapPost("/lock", LockAsync);
        group.MapGet("/materials", ListAsync).Produces<AuditMaterialDto[]>();
        group.MapGet("/materials/{materialId:guid}/versions", ListVersionsAsync).Produces<AuditVersionDto[]>();
        group.MapPost("/folders", CreateFolderAsync).Produces<AuditMaterialDto>();
        group.MapPut("/materials/{materialId:guid}", ChangeMaterialAsync).Produces<AuditMaterialDto>();
        group.MapDelete("/materials/{materialId:guid}", DeleteAsync);
        group.MapPost("/materials/{materialId:guid}/copy", CopyAsync).Produces<AuditMaterialDto>();
        group.MapPost("/upload", UploadAsync).Produces<AuditMaterialDto>();
        group.MapPost("/materials/{materialId:guid}/verify", VerifyAsync);
        group.MapGet("/materials/{materialId:guid}/preview", PreviewAsync);
        group.MapPost("/materials/{materialId:guid}/download", DownloadAsync);
        group.MapPost("/import", ImportAsync).Produces<AuditMaterialDto>();
        group.MapPost("/zip", ZipAsync);
        group.MapPost("/change-password", ChangePasswordAsync);
        MapSharingManagement(group);
        MapShareStatistics(group);
    }

    private static async Task<IResult> GetStateAsync(Guid orgId, Guid auditId, ICurrentUserContext user,
        AppDbContext db, AuditSessionCache cache, IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        var key = await db.AuditKeys.AsNoTracking().Where(a => a.AuditId == auditId)
            .Select(a => new { a.UsedBytes, a.ItemCount }).SingleOrDefaultAsync(token);
        var availability = await cache.AvailabilityAsync(token);
        return Results.Ok(new
        {
            Available = availability == "ready", Availability = availability, Initialized = key is not null,
            ConfigurationIssue = availability == "configuration-required" ? cache.ConfigurationIssue ?? "redis-invalid" : null,
            UsedBytes = key?.UsedBytes, ItemCount = key?.ItemCount,
            AllowPlainZip = options.Value.AllowPlainZip && await user.HasPermissionAsync(orgId, "audit-export-plain", true, auditId),
        });
    }

    private static async Task<IResult> InitializeAsync(Guid orgId, Guid auditId, AuditPassword input, ICurrentUserContext user,
        AppDbContext db, AuditKeys keys, AuditSessionCache cache, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        if (!cache.Configured) return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        if (!AuditKeys.ValidPassword(input.Password) || input.Password != input.Confirmation || !input.UnderstandsLoss)
            return Results.BadRequest("Confirm an audit password of 16 to 1024 characters and acknowledge password loss.");
        if (!await cache.PermitUnlockAsync(auditId, user.UserId)) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        if (await db.AuditKeys.AnyAsync(a => a.AuditId == auditId, token)) return Results.Conflict();

        using var permit = AuditKeys.TryBeginDerivation();
        if (permit is null) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        db.AuditKeys.Add(keys.Create(auditId, input.Password!));
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateException)
        {
            if (!await db.AuditKeys.AnyAsync(a => a.AuditId == auditId, token)) throw;
            return Results.Conflict();
        }
        return Results.NoContent();
    }

    private static async Task<IResult> UnlockAsync(Guid orgId, Guid auditId, AuditPassword input, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, AuditSessionCache cache, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        if (!cache.Configured) return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        if (!AuditSessions.TryLogin(context, out var login) || !AuditKeys.ValidPassword(input.Password)) return Results.BadRequest();
        if (!await cache.PermitUnlockAsync(auditId, user.UserId)) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        var row = await db.AuditKeys.AsNoTracking().SingleOrDefaultAsync(a => a.AuditId == auditId, token);
        if (row is null) return Results.Conflict("Configure the audit repository first.");

        using var permit = AuditKeys.TryBeginDerivation();
        if (permit is null) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        var key = AuditKeys.Unlock(row, input.Password!);
        if (key is null) return Results.BadRequest("The audit password is incorrect.");
        try
        {
            var canWrite = await AuthorizedAsync(orgId, auditId, true, user, db, token);
            return Results.Ok(await sessions.OpenAsync(auditId, user.UserId, login, row.Generation, key, canWrite, token));
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    private static async Task<IResult> ExtendAsync(Guid orgId, Guid auditId, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var result = await sessions.ExtendAsync(access.Session, token);
        return result is null ? Locked() : Results.Ok(result);
    }

    private static async Task<IResult> LockAsync(Guid orgId, Guid auditId, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        if (!AuditSessions.TryLogin(context, out var login)) return Results.Forbid();
        await sessions.LockAsync(auditId, user.UserId, login, token);
        return Results.NoContent();
    }

    private static async Task<bool> AuthorizedAsync(Guid orgId, Guid auditId, bool write,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await user.HasPermissionAsync(orgId, History, false, auditId) ||
            !await user.HasPermissionAsync(orgId, Files, write, auditId)) return false;
        var audit = await db.OrganizationAudits.AsNoTracking()
            .Where(a => a.Id == auditId && a.OrganizationId == orgId)
            .Join(db.Organizations, a => a.OrganizationId, o => o.Id, (a, o) => new { a.Status, o.IsArchived, o.HiddenModules })
            .SingleOrDefaultAsync(token);
        if (audit is null || audit.IsArchived || audit.HiddenModules.Contains(History)) return false;
        return !write || audit.Status is not ("completed" or "archived" or "cancelled") ||
            await user.HasPermissionAsync(orgId, "audit-lifecycle", true, auditId);
    }

    private static IResult Locked() => Results.Problem("Unlock the audit repository to continue.", statusCode: 423);

    private sealed record AuditPassword(string? Password, string? Confirmation, bool UnderstandsLoss);
}
