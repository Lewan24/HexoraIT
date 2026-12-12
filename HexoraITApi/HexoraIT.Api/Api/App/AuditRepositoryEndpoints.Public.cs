using System.Diagnostics;
using System.Security.Cryptography;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    internal static void MapPublicAuditEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/audit-share").WithTags("Public audit portal").AllowAnonymous();
        group.AddEndpointFilter(async (context, next) =>
        {
            var response = context.HttpContext.Response;
            response.Headers.CacheControl = "no-store";
            response.Headers["Referrer-Policy"] = "no-referrer";
            response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            response.Headers.XContentTypeOptions = "nosniff";
            response.Headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";
            try
            {
                var services = context.HttpContext.RequestServices;
                var policy = services.GetRequiredService<AuditSharePolicy>();
                if (!policy.Options.Enabled) return Denied();
                if (!await policy.PermitClientAsync(services.GetRequiredService<AppDbContext>(),
                    AuditSharePolicy.Address(context.HttpContext), context.HttpContext.RequestAborted)) return Results.StatusCode(429);
                return await next(context);
            }
            catch (RedisException) { return Results.StatusCode(StatusCodes.Status503ServiceUnavailable); }
        });
        group.MapPost("/info", PublicInfoAsync).WithMetadata(new RequestSizeLimitAttribute(2048));
        group.MapPost("/authenticate", PublicAuthenticateAsync).WithMetadata(new RequestSizeLimitAttribute(16384));
        group.MapPost("/denied", PublicRedirectAsync).WithMetadata(new RequestSizeLimitAttribute(2048));
        group.MapPost("/materials", PublicListAsync).WithMetadata(new RequestSizeLimitAttribute(2048));
        group.MapGet("/materials/{entryId:guid}/preview", PublicPreviewAsync);
        group.MapGet("/materials/{entryId:guid}/download", PublicDownloadAsync);
        group.MapPost("/zip", PublicArchiveAsync).WithMetadata(new RequestSizeLimitAttribute(16384));
        group.MapPost("/logout", PublicLogoutAsync);
    }

    private static async Task<IResult> PublicInfoAsync(PublicCode input, HttpContext context, AppDbContext db,
        AuditShares shares, AuditSharePolicy policy, AuditSessionCache cache, CancellationToken token)
    {
        if (!policy.Options.Enabled || !cache.Configured || !AuditShares.ValidCode(input.Code)) return Denied();
        var address = AuditSharePolicy.Address(context);
        if (!await policy.PermitLinkAsync(db, input.Code!, token)) return Results.StatusCode(429);
        var row = await shares.AccessibleLinks().SingleOrDefaultAsync(l => l.Code == input.Code, token);
        if (!IsActive(row) || !await shares.IsVisibleAsync(row!.Id, token))
        {
            if (row is not null) await shares.RecordAsync(row.Id, context, "open", "inactive", token);
            return Denied();
        }
        var link = row!;
        var allow = AuditSharePolicy.Allows(link, address);
        var blocked = await AuditSharePolicy.BlockedAsync(db, link.Id, address, DateTime.UtcNow, token);
        await shares.RecordAsync(link.Id, context, "open", !allow ? "ip_denied" : blocked ? "ip_blocked" : "success", token);
        return allow && !blocked ? Results.Ok(PublicDetails(link)) : Denied(policy.Redirect(link.DenialRedirect) is not null);
    }

    private static async Task<IResult> PublicAuthenticateAsync(PublicCredentials input, HttpContext context, AppDbContext db,
        AuditShares shares, AuditSharePolicy policy, AuditSessionCache cache, CancellationToken token)
    {
        if (!policy.Options.Enabled || !cache.Configured) return Denied();
        var code = AuditShares.ValidCode(input.Code) ? input.Code! : "invalid";
        var address = AuditSharePolicy.Address(context);
        if (!await policy.PermitLinkAsync(db, code, token) || !policy.TryBeginAuthentication()) return Results.StatusCode(429);
        var timer = Stopwatch.StartNew();
        try
        {
            var now = DateTime.UtcNow;
            var row = await shares.AccessibleLinks().SingleOrDefaultAsync(l => l.Code == code, token);
            var active = IsActive(row) && await shares.IsVisibleAsync(row!.Id, token);
            var allowsIp = active && AuditSharePolicy.Allows(row!, address);
            var blocked = allowsIp && await AuditSharePolicy.BlockedAsync(db, row!.Id, address, now, token);
            var eligible = allowsIp && !blocked;
            var validInput = AuditShares.ValidPassword(input.Password);
            var key = AuditShares.Unwrap(eligible ? row : null, validInput ? input.Password! : "invalid audit share credential");
            try
            {
                if (!eligible || !validInput || key is null)
                {
                    if (row is not null)
                    {
                        if (eligible) await policy.FailedAsync(db, row.Id, address, now, token);
                        var outcome = !active ? "inactive" : !allowsIp ? "ip_denied" : blocked ? "ip_blocked" : "bad_password";
                        shares.Record(row.Id, context, "authenticate", outcome);
                        if (eligible && await AuditSharePolicy.BlockedAsync(db, row.Id, address, now, token))
                            shares.Record(row.Id, context, "ip_blocked", "automatic");
                        await db.SaveChangesAsync(token);
                    }
                    var delay = TimeSpan.FromMilliseconds(160) - timer.Elapsed;
                    if (delay > TimeSpan.Zero) await Task.Delay(delay, token);
                    return Denied(active && !eligible && policy.Redirect(row!.DenialRedirect) is not null);
                }
                if (!await shares.AccessibleLinks().AnyAsync(l => l.Id == row!.Id && l.Enabled && !l.Revoked &&
                    l.Generation == row.Generation && l.ExpiresAt > DateTime.UtcNow, token) ||
                    await AuditSharePolicy.BlockedAsync(db, row!.Id, address, DateTime.UtcNow, token)) return Denied();
                var result = await shares.OpenAsync(row!, address, key, token);
                await shares.RecordAsync(row!.Id, context, "authenticate", "success", token, result.Session.Id);
                return Results.Ok(new { result.Token, result.Session.ExpiresAt, Link = PublicDetails(row) });
            }
            finally { if (key is not null) CryptographicOperations.ZeroMemory(key); }
        }
        finally { policy.EndAuthentication(); }
    }

    private static async Task<IResult> PublicRedirectAsync(HttpRequest request, HttpContext context, AppDbContext db,
        AuditShares shares, AuditSharePolicy policy, CancellationToken token)
    {
        if (!policy.Options.Enabled || !request.HasFormContentType) return Denied();
        var form = await request.ReadFormAsync(token);
        var code = form["code"].ToString();
        if (!AuditShares.ValidCode(code)) return Denied();
        var addr = AuditSharePolicy.Address(context);
        if (!await policy.PermitLinkAsync(db, code, token)) return Results.StatusCode(429);
        var link = await shares.AccessibleLinks().SingleOrDefaultAsync(l => l.Code == code, token);
        if (!IsActive(link) || !await shares.IsVisibleAsync(link!.Id, token) || policy.Redirect(link.DenialRedirect) is not { } target ||
            AuditSharePolicy.Allows(link, addr) && !await AuditSharePolicy.BlockedAsync(db, link.Id, addr, DateTime.UtcNow, token)) return Denied();
        await shares.RecordAsync(link.Id, context, "deny_redirect", "success", token);
        context.Response.Headers.Location = target;
        return Results.StatusCode(StatusCodes.Status303SeeOther);
    }

    private static async Task<IResult> PublicListAsync(PublicSearch input, HttpContext context,
        AppDbContext db, AuditShares shares, AuditSharePolicy policy, CancellationToken token)
    {
        using var access = await shares.ReadAsync(context, token);
        if (access is null) return Denied();
        if (!await policy.PermitLinkAsync(db, access.Link.Code, token)) return Results.StatusCode(429);
        var (parent, search, page) = input;
        if (search?.Length > 200 || page is < 1 or > 10000) return Results.BadRequest();
        var entries = db.AuditShareEntries.AsNoTracking().Where(e => e.LinkId == access.Link.Id);
        if (string.IsNullOrWhiteSpace(search)) entries = entries.Where(e => e.ParentId == parent);
        var found = await entries.Include(e => e.Version).ToArrayAsync(token);
        var materials = found.Select(e => new PublicMaterial(e.Id, e.ParentId, AuditShares.ReadName(e, access.Key),
            e.VersionId is null, e.Version?.Size));
        if (!string.IsNullOrWhiteSpace(search)) materials = materials.Where(m => m.Name.Contains(search.Trim(), StringComparison.OrdinalIgnoreCase));
        var ordered = materials.OrderByDescending(m => m.Folder).ThenBy(m => m.Name, StringComparer.OrdinalIgnoreCase)
            .Skip(((page ?? 1) - 1) * 100).Take(101).ToArray();
        return Results.Ok(new { Items = ordered.Take(100), More = ordered.Length > 100 });
    }

    private static Task<IResult> PublicPreviewAsync(Guid entryId, HttpContext context, AppDbContext db, AuditShares shares,
        AuditSharePolicy policy, AuditMaterials materials, AuditObjectStore store, CancellationToken token) =>
        ServeSharedFileAsync(entryId, true, context, db, shares, policy, materials, store, token);

    private static Task<IResult> PublicDownloadAsync(Guid entryId, HttpContext context, AppDbContext db, AuditShares shares,
        AuditSharePolicy policy, AuditMaterials materials, AuditObjectStore store, CancellationToken token) =>
        ServeSharedFileAsync(entryId, false, context, db, shares, policy, materials, store, token);

    private static async Task<IResult> ServeSharedFileAsync(Guid entryId, bool preview, HttpContext context, AppDbContext db,
        AuditShares shares, AuditSharePolicy policy, AuditMaterials materials, AuditObjectStore store, CancellationToken token)
    {
        using var access = await shares.ReadAsync(context, token);
        if (access is null) return Denied();
        if (!await policy.PermitLinkAsync(db, access.Link.Code, token)) return Results.StatusCode(429);
        var action = preview ? "preview" : "download";
        if (!(preview ? access.Link.Preview : access.Link.Download))
        {
            await shares.RecordAsync(access.Link.Id, context, action, "permission_denied", token, access.Session.Id, entryId);
            return Denied();
        }
        var entry = await db.AuditShareEntries.AsNoTracking().Include(e => e.Version)
            .SingleOrDefaultAsync(e => e.LinkId == access.Link.Id && e.Id == entryId && e.VersionId != null, token);
        if (entry?.Version is not { } version)
        {
            await shares.RecordAsync(access.Link.Id, context, action, "outside_scope", token, access.Session.Id);
            return Results.NotFound();
        }
        if (preview && version.Size > 32L * 1024 * 1024) return Results.StatusCode(413);
        if (!store.TryBeginTransfer()) return Results.StatusCode(429);
        try
        {
            var name = AuditShares.ReadName(entry, access.Key);
            var mime = "application/octet-stream";
            if (preview)
            {
                using var probe = new PreviewProbe();
                try { await WritePublicFileAsync(entry, access.Key, materials, probe, token); }
                catch (PrefixReadException) { }
                mime = PreviewMime(name, probe.Prefix);
                if (mime is null) return Results.StatusCode(415);
            }
            if (!preview && !await ConsumeDownloadAsync(db, access, false, token))
            {
                await shares.RecordAsync(access.Link.Id, context, action, "limit_or_revoked", token, access.Session.Id, entryId);
                return Denied();
            }
            await shares.RecordAsync(access.Link.Id, context, action, "started", token, access.Session.Id, entryId);
            var result = await StreamAsync(context, name, mime, preview,
                (output, abort) => WritePublicFileAsync(entry, access.Key, materials, output, abort), token);
            await RecordPublicTransferAsync(shares, access, context, action, result, entryId);
            return result;
        }
        catch (Exception error) when (error is CryptographicException or IOException)
        {
            return Results.Conflict("The shared material could not be verified.");
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<IResult> PublicArchiveAsync(PublicArchive request, HttpContext context,
        AppDbContext db, AuditShares shares, AuditSharePolicy policy, AuditMaterials materials, AuditObjectStore store,
        CancellationToken token)
    {
        using var access = await shares.ReadAsync(context, token);
        if (access is null) return Denied();
        if (!await policy.PermitLinkAsync(db, access.Link.Code, token)) return Results.StatusCode(429);
        if (!access.Link.Archive)
        {
            await shares.RecordAsync(access.Link.Id, context, "archive", "permission_denied", token, access.Session.Id);
            return Denied();
        }
        if (!AuditShares.ValidPassword(request.Password)) return Denied();
        if (!policy.TryBeginAuthentication()) return Results.StatusCode(429);
        byte[]? proof = null;
        try
        {
            proof = AuditShares.Unwrap(access.Link, request.Password!);
            if (proof is null || !CryptographicOperations.FixedTimeEquals(proof, access.Key))
            {
                await policy.FailedAsync(db, access.Link.Id, access.Session.Address, DateTime.UtcNow, token);
                await shares.RecordAsync(access.Link.Id, context, "archive", "bad_password", token, access.Session.Id);
                return Denied();
            }
        }
        finally
        {
            if (proof is not null) CryptographicOperations.ZeroMemory(proof);
            policy.EndAuthentication();
        }
        if (!store.TryBeginExport()) return Results.StatusCode(429);
        try
        {
            var scope = await db.AuditShareEntries.AsNoTracking().Include(e => e.Version)
                .Where(e => e.LinkId == access.Link.Id).OrderBy(e => e.Id).ToArrayAsync(token);
            var entries = PublicArchiveEntries(scope, access.Key);
            var keys = scope.Where(e => e.VersionId.HasValue).ToDictionary(e => e.VersionId!.Value);
            if (!await ConsumeDownloadAsync(db, access, true, token)) return Denied();
            await shares.RecordAsync(access.Link.Id, context, "archive", "started", token, access.Session.Id);
            var result = await StreamAsync(context, "audit.zip", "application/zip", false,
                (output, abort) => WriteZipCoreAsync(output, entries, request.Password, true,
                    (version, file, cancel) => WritePublicFileAsync(keys[version.Id], access.Key, materials, file, cancel), abort), token);
            await RecordPublicTransferAsync(shares, access, context, "archive", result);
            return result;
        }
        finally { store.EndExport(); }
    }

    private static ArchiveEntry[] PublicArchiveEntries(AuditShareEntry[] scope, byte[] key)
    {
        var ids = scope.Select(e => e.Id).ToHashSet();
        var entries = scope.ToLookup(e => e.ParentId is { } parent && ids.Contains(parent) ? e.ParentId : null);
        var output = new List<ArchiveEntry>();
        var paths = new Queue<(Guid? Folder, string Path)>();
        paths.Enqueue((null, ""));
        while (paths.TryDequeue(out var directory))
        {
            var occupied = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var entry in entries[directory.Folder])
            {
                var original = AuditShares.ReadName(entry, key);
                if (!SafeArchiveSegment(original)) throw new InvalidDataException("A shared file has an invalid archive name.");
                var name = original;
                for (var suffix = 2; !occupied.Add(name); suffix++) name = $"{suffix}-{original}";
                var path = directory.Path + name;
                if (path.Length > 4096) throw new InvalidDataException("An archive path is too long.");
                output.Add(new(path, entry.Version, entry.VersionId is null));
                if (entry.VersionId is null) paths.Enqueue((entry.Id, path + "/"));
            }
        }
        return output.ToArray();
    }

    private static async Task WritePublicFileAsync(AuditShareEntry entry, byte[] linkKey, AuditMaterials materials,
        Stream output, CancellationToken token)
    {
        var key = AuditShares.GetFileKey(entry, linkKey);
        try
        {
            if (!await materials.CopyWithFileKeyAsync(entry.Version!, key, output, token))
                throw new CryptographicException("The shared material failed verification.");
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    private static async Task<bool> ConsumeDownloadAsync(AppDbContext db, PublicLease access, bool archive, CancellationToken token)
    {
        var now = DateTime.UtcNow;
        return await db.AuditShareLinks.Where(l => l.Id == access.Link.Id && l.Generation == access.Session.Generation &&
            l.Enabled && !l.Revoked && l.ExpiresAt > now && (archive ? l.Archive : l.Download) &&
            (l.DownloadLimit == null || l.DownloadsUsed < l.DownloadLimit))
            .ExecuteUpdateAsync(set => set.SetProperty(l => l.DownloadsUsed, l => l.DownloadsUsed + 1), token) == 1;
    }

    private static async Task<IResult> PublicLogoutAsync(HttpContext context, AppDbContext db,
        AuditShares shares, AuditSessionCache cache, CancellationToken token)
    {
        using var access = await shares.ReadAsync(context, token);
        if (access is not null)
        {
            await db.AuditShareSessions.Where(s => s.Id == access.Session.Id).ExecuteDeleteAsync(token);
            await cache.DeleteAsync(access.Session.Id);
            await shares.RecordAsync(access.Link.Id, context, "logout", "success", token, access.Session.Id);
        }
        return Results.NoContent();
    }

    private static bool IsActive(AuditShareLink? link) => link is { Enabled: true, Revoked: false } && link.ExpiresAt > DateTime.UtcNow;

    private static async Task RecordPublicTransferAsync(AuditShares shares, PublicLease access, HttpContext context,
        string action, IResult result, Guid? entry = null)
    {
        var outcome = context.RequestAborted.IsCancellationRequested ? "aborted" :
            result is IStatusCodeHttpResult { StatusCode: >= 400 } ? "error" : "success";
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        await shares.RecordAsync(access.Link.Id, context, action, outcome, timeout.Token, access.Session.Id, entry);
    }
    private static IResult Denied(bool redirect = false) => Results.Json(new { Redirect = redirect }, statusCode: 403);
    private static object PublicDetails(AuditShareLink link) =>
        new { link.PublicTitle, link.PublicDescription, link.ExpiresAt, link.Preview, link.Download, link.Archive };
    private sealed record PublicCode(string? Code);
    private sealed record PublicCredentials(string? Code, string? Password);
    private sealed record PublicArchive(string? Password);
    private sealed record PublicSearch(Guid? Parent, string? Search, int? Page);
}
