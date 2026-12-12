using System.Security.Cryptography;
using System.Text.Json;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static readonly JsonSerializerOptions RequestJson = new(JsonSerializerDefaults.Web);

    private static async Task<IResult> ListAsync(Guid orgId, Guid auditId, Guid? parent, string? search, string? sort, bool? folders, bool? allEntries,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        if (search?.Length > 200) return Results.BadRequest();

        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        if (parent is not null && !await materials.Entries(auditId).AnyAsync(a => a.Id == parent && a.IsFolder, token))
            return Results.NotFound();
        var query = materials.Entries(auditId).AsNoTracking();
        if (folders == true) query = query.Where(a => a.IsFolder);
        else if (allEntries != true && string.IsNullOrWhiteSpace(search)) query = query.Where(a => a.ParentId == parent);
        var entries = await query.Select(m => new
        {
            Material = m,
            Latest = m.Versions.OrderByDescending(v => v.Number).FirstOrDefault(),
            Author = db.Users.Where(u => u.Id == m.CreatedBy).Select(u => u.DisplayName).FirstOrDefault(),
        }).ToListAsync(token);
        var term = search?.Trim();
        var rows = entries.Select(entry => AuditMaterials.ToDto(entry.Material,
            AuditMaterials.ReadMetadata(entry.Material, row, access.Key), entry.Latest) with { Author = entry.Author });
        if (!string.IsNullOrEmpty(term))
            rows = rows.Where(m => m.Name.Contains(term, StringComparison.OrdinalIgnoreCase) || m.Description.Contains(term, StringComparison.OrdinalIgnoreCase));
        var ordered = rows.OrderByDescending(m => m.IsFolder);
        var result = sort == "recent" ? ordered.ThenByDescending(m => m.UpdatedAt).ThenBy(m => m.Name)
            : ordered.ThenBy(m => m.Name, StringComparer.OrdinalIgnoreCase);
        await sessions.TouchAsync(access.Session, token);
        return Results.Ok(result.ToArray());
    }

    private static async Task<IResult> ListVersionsAsync(Guid orgId, Guid auditId, Guid materialId, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        if (!await materials.Entries(auditId).AnyAsync(m => m.Id == materialId && !m.IsFolder, token))
            return Results.NotFound();
        var versions = await materials.Versions(auditId, materialId).AsNoTracking()
            .OrderByDescending(v => v.Number).Take(1000)
            .Select(v => new AuditVersionDto(v.Id, v.Number, v.Size, v.CreatedAt,
                db.Users.Where(u => u.Id == v.CreatedBy).Select(u => u.DisplayName).FirstOrDefault())).ToArrayAsync(token);
        await sessions.TouchAsync(access.Session, token);
        return Results.Ok(versions);
    }

    private static async Task<IResult> CreateFolderAsync(Guid orgId, Guid auditId, MaterialInput input,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        if (row.ItemCount >= options.Value.MaxItems) return Results.Conflict("The audit repository item limit was reached.");
        if (!await materials.IsValidParentAsync(auditId, input.ParentId, null, token)) return Results.NotFound();

        var material = NewMaterial(auditId, input.ParentId, user.UserId, folder: true);
        var metadata = AuditMaterials.Normalize(input.Name, input.Description, null, folder: true);
        AuditMaterials.SetMetadata(material, row, access.Key, metadata);
        if (await materials.Entries(auditId).AnyAsync(m => m.NameIndex == material.NameIndex, token))
            return Results.Conflict("A material with this name exists in the folder.");
        row.ItemCount++;
        db.AuditMaterials.Add(material);
        if (!await CommitAsync(row, db, token)) return ConcurrentChange();
        context.Items[AuditJournalCapture.Resource] = material.Id;
        await sessions.TouchAsync(access.Session, token);
        return Results.Ok(AuditMaterials.ToDto(material, metadata, null));
    }

    private static async Task<IResult> ChangeMaterialAsync(Guid orgId, Guid auditId, Guid materialId, MaterialInput input,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var item = await materials.Entries(auditId).SingleOrDefaultAsync(m => m.Id == materialId, token);
        if (item is null) return Results.NotFound();
        if (!await materials.IsValidParentAsync(auditId, input.ParentId, item.Id, token))
            return Results.BadRequest("Choose a folder in this audit outside the selected material.");
        var metadata = AuditMaterials.Normalize(input.Name, input.Description, input.Kind, item.IsFolder);
        var previous = AuditMaterials.ReadMetadata(item, row, access.Key);
        var moved = item.ParentId != input.ParentId;
        item.ParentId = input.ParentId;
        item.UpdatedAt = DateTime.UtcNow;
        AuditMaterials.SetMetadata(item, row, access.Key, metadata);
        if (await materials.Entries(auditId).AnyAsync(m => m.Id != item.Id && m.NameIndex == item.NameIndex, token))
            return Results.Conflict("A material with this name exists in the folder.");
        if (!await CommitAsync(row, db, token)) return ConcurrentChange();
        context.Items[AuditJournalCapture.Operation] = moved ? "material_moved" :
            previous.Name != metadata.Name ? "material_renamed" : "material_updated";
        var version = await materials.Versions(auditId, item.Id).OrderByDescending(v => v.Number).FirstOrDefaultAsync(token);
        await sessions.TouchAsync(access.Session, token);
        return Results.Ok(AuditMaterials.ToDto(item, metadata, version));
    }

    private static async Task<IResult> UploadAsync(Guid orgId, Guid auditId, ICurrentUserContext user, HttpContext context,
        AppDbContext db, AuditSessions sessions, AuditMaterials materials, AuditObjectStore store,
        IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();

        var request = context.Request;
        if (request.ContentLength is not long size || size < 0 || size > options.Value.MaxFileBytes || size > options.Value.MaxRepositoryBytes - row.UsedBytes)
            return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } maxBody)
            maxBody.MaxRequestBodySize = options.Value.MaxFileBytes;
        var encoded = request.Headers["X-Audit-Material"].ToString();
        if (encoded is { Length: 0 or > 24000 }) return Results.BadRequest("Missing or invalid material metadata.");
        var details = JsonSerializer.Deserialize<MaterialInput>(WebEncoders.Base64UrlDecode(encoded), RequestJson);
        if (details is null) return Results.BadRequest("Missing material metadata.");
        if (!await materials.IsValidParentAsync(auditId, details.ParentId, null, token)) return Results.NotFound();

        var metadata = AuditMaterials.Normalize(details.Name, details.Description, details.Kind, folder: false);
        var index = AuditMaterials.Index(access.Key, details.ParentId, metadata.Name);
        var item = await materials.Entries(auditId).SingleOrDefaultAsync(m => m.NameIndex == index, token);
        AuditMaterialVersion? previous = null;
        if (item is not null)
        {
            if (item.IsFolder) return Results.Conflict("A folder with this name already exists.");
            previous = await materials.Versions(auditId, item.Id).OrderByDescending(v => v.Number).FirstOrDefaultAsync(token);
            if (previous?.Number >= Math.Clamp(options.Value.MaxVersionsPerFile, 1, 1000))
                return Results.Conflict("The audit file version limit was reached.");
            if (previous is null || details.ExpectedVersion != previous.Id)
                return Results.Conflict(new { Message = "Confirm creation of a new version.", CurrentVersion = previous?.Id });
        }
        else
        {
            if (details.ExpectedVersion is not null) return ConcurrentChange();
            if (row.ItemCount >= options.Value.MaxItems) return Results.Conflict("The audit repository item limit was reached.");
            item = NewMaterial(auditId, details.ParentId, user.UserId, folder: false);
            row.ItemCount++;
            db.AuditMaterials.Add(item);
        }

        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromHours(1));
            var version = await materials.WriteVersionAsync(row, item, (previous?.Number ?? 0) + 1,
                request.Body, size, access.Key, user.UserId, timeout.Token);
            AuditMaterials.SetMetadata(item, row, access.Key, metadata);
            item.UpdatedAt = version.CreatedAt;
            row.UsedBytes += size;
            db.AuditMaterialVersions.Add(version);
            if (!await CommitAsync(row, db, token))
            {
                store.Delete(auditId, version.Id);
                return ConcurrentChange();
            }
            await sessions.TouchAsync(access.Session, token);
            context.Items[AuditJournalCapture.Resource] = item.Id;
            return Results.Ok(AuditMaterials.ToDto(item, metadata, version));
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<IResult> DeleteAsync(Guid orgId, Guid auditId, Guid materialId, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials, AuditObjectStore store,
        CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var item = await materials.Entries(auditId).Include(m => m.Versions).SingleOrDefaultAsync(m => m.Id == materialId, token);
        if (item is null) return Results.NotFound();
        if (await materials.Entries(auditId).AnyAsync(m => m.ParentId == item.Id, token))
            return Results.Conflict("Move or delete the contents of this folder first.");
        var versions = item.Versions.ToArray();
        row.ItemCount--;
        row.UsedBytes -= versions.Sum(v => v.Size);
        db.AuditMaterials.Remove(item);
        if (!await CommitAsync(row, db, token)) return ConcurrentChange();
        foreach (var version in versions)
        {
            try { store.Delete(auditId, version.Id); }
            catch (IOException) { /* The unreferenced encrypted object will be retried by cleanup. */ }
        }
        await sessions.TouchAsync(access.Session, token);
        return Results.NoContent();
    }

    private static async Task<IResult> VerifyAsync(Guid orgId, Guid auditId, Guid materialId, Guid? versionId,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        AuditObjectStore store, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var query = materials.Versions(auditId, materialId).AsNoTracking();
        if (versionId is not null) query = query.Where(v => v.Id == versionId);
        var version = await query.OrderByDescending(v => v.Number).FirstOrDefaultAsync(token);
        if (version is null) return Results.NotFound();
        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        try
        {
            var valid = await materials.CopyPlaintextAsync(version, access.Key, Stream.Null, token);
            if (!valid) context.Items[AuditJournalCapture.Outcome] = "integrity_failed";
            await sessions.TouchAsync(access.Session, token);
            return Results.Ok(new { Valid = valid, Sha256 = Convert.ToHexString(version.Sha256) });
        }
        catch (Exception error) when (error is CryptographicException or InvalidDataException or IOException)
        {
            context.Items[AuditJournalCapture.Outcome] = "integrity_failed";
            return Results.Ok(new { Valid = false, Sha256 = Convert.ToHexString(version.Sha256) });
        }
        finally { store.EndTransfer(); }
    }

    private static AuditMaterial NewMaterial(Guid audit, Guid? parent, Guid author, bool folder)
    {
        var now = DateTime.UtcNow;
        return new()
        {
            AuditId = audit, Id = Guid.NewGuid(), ParentId = parent, IsFolder = folder, CreatedBy = author,
            CreatedAt = now, UpdatedAt = now,
        };
    }

    private static Task<AuditKey?> CurrentKeyAsync(AppDbContext db, AuditKeyLease access, CancellationToken token) =>
        db.AuditKeys.SingleOrDefaultAsync(k => k.AuditId == access.Session.AuditId && k.Generation == access.Session.Generation, token);

    private static async Task<bool> CommitAsync(AuditKey row, AppDbContext db, CancellationToken token)
    {
        row.Revision = Guid.NewGuid();
        try { await db.SaveChangesAsync(token); return true; }
        catch (DbUpdateConcurrencyException) { return false; }
        catch (DbUpdateException error) when (error.InnerException is Npgsql.PostgresException { SqlState: "23505" }) { return false; }
    }

    private static IResult ConcurrentChange() => Results.Conflict("The repository changed. Refresh and retry.");
    private sealed record MaterialInput(string? Name, string? Description, string? Kind, Guid? ParentId, Guid? ExpectedVersion);
}
