using System.Security.Cryptography;
using System.Text.Json;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using ICSharpCode.SharpZipLib;
using ICSharpCode.SharpZipLib.Zip;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static async Task<IResult> PreviewAsync(Guid orgId, Guid auditId, Guid materialId, Guid? versionId,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        AuditObjectStore store, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var target = await FileAsync(db, materials, access, materialId, versionId, token);
        if (target is null) return Results.NotFound();
        if (target.Version.Size > 32L * 1024 * 1024) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        try
        {
            using var probe = new PreviewProbe();
            try { await materials.CopyPlaintextAsync(target.Version, access.Key, probe, token); }
            catch (PrefixReadException) { }
            var mime = PreviewMime(target.Metadata.Name, probe.Prefix);
            if (mime is null) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
            await sessions.TouchAsync(access.Session, token);
            LogTransfer(context, "audit_material_preview", user.UserId, materialId, orgId);
            context.Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; frame-ancestors 'none'";
            return await StreamAsync(context, target.Metadata.Name, mime, true,
                (output, abort) => WriteVerifiedAsync(materials, target.Version, access.Key, output, abort), token);
        }
        catch (Exception error) when (error is CryptographicException or IOException)
        {
            return Results.Conflict("The audit material failed verification.");
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<IResult> DownloadAsync(Guid orgId, Guid auditId, Guid materialId, TransferRequest request,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        AuditObjectStore store, AuditSessionCache cache, IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token) ||
            !await user.HasPermissionAsync(orgId, "audit-download", false, auditId)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var target = await FileAsync(db, materials, access, materialId, request.VersionId, token);
        if (target is null) return Results.NotFound();
        if (request.Mode is not ("plaintext" or "encrypted")) return Results.BadRequest("Choose a download mode.");
        var failure = await ConfirmAsync(auditId, user.UserId, request.AuditPassword, null,
            access, db, cache, null, token);
        if (failure is not null) return failure;
        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        try
        {
            await sessions.TouchAsync(access.Session, token);
            LogTransfer(context, request.Mode == "plaintext" ? "audit_material_plaintext_download" : "audit_material_encrypted_download",
                user.UserId, materialId, orgId);
            if (request.Mode == "plaintext")
                return await StreamAsync(context, target.Metadata.Name, "application/octet-stream", false,
                    (output, abort) => WriteVerifiedAsync(materials, target.Version, access.Key, output, abort), token);
            return await StreamAsync(context, target.Metadata.Name + ".hxaudit", "application/octet-stream", false,
                (output, abort) => AuditExportContainer.WriteAsync(output, request.AuditPassword!, options.Value.KdfIterations,
                    target.Version.Size, (plain, cancel) => WriteVerifiedAsync(materials, target.Version, access.Key, plain, cancel), abort), token);
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<IResult> ImportAsync(Guid orgId, Guid auditId, HttpContext context,
        ICurrentUserContext user, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        AuditObjectStore store, AuditSessionCache cache, IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();

        var request = context.Request;
        if (request.ContentLength is not long length || length < 145 ||
            length > options.Value.MaxFileBytes + options.Value.MaxFileBytes / 1024 + 65536)
            return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } maxBody)
            maxBody.MaxRequestBodySize = length;
        if (!MediaTypeHeaderValue.TryParse(request.ContentType, out var media) || media.MediaType != "multipart/form-data")
            return Results.BadRequest();
        var boundary = HeaderUtilities.RemoveQuotes(media.Boundary).Value;
        if (boundary is null || boundary.Length is 0 or > 128) return Results.BadRequest();
        var reader = new MultipartReader(boundary, request.Body) { HeadersCountLimit = 8, HeadersLengthLimit = 4096, BodyLengthLimit = length };
        var details = await reader.ReadNextSectionAsync(token);
        if (details is null) return Results.BadRequest();
        var buffer = new byte[16385];
        ImportInput? import;
        try
        {
            var read = await details.Body.ReadAtLeastAsync(buffer, buffer.Length, false, token);
            if (read == buffer.Length) return Results.BadRequest();
            import = JsonSerializer.Deserialize<ImportInput>(buffer.AsSpan(0, read), RequestJson);
        }
        finally { CryptographicOperations.ZeroMemory(buffer); }
        var file = await reader.ReadNextSectionAsync(token);
        if (file is null || import is null || !AuditKeys.ValidPassword(import.ExportPassword)) return Results.BadRequest();
        if (!await cache.PermitUnlockAsync(auditId, user.UserId)) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);

        try
        {
            using var importHeader = await AuditExportContainer.ReadHeaderAsync(file.Body, import.ExportPassword!, options.Value.MaxFileBytes, token);
            var row = await CurrentKeyAsync(db, access, token);
            if (row is null) return Locked();
            if (row.ItemCount >= options.Value.MaxItems || importHeader.Size > options.Value.MaxRepositoryBytes - row.UsedBytes)
                return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            if (!await materials.IsValidParentAsync(auditId, import.ParentId, null, token)) return Results.NotFound();
            var metadata = AuditMaterials.Normalize(import.Name, null, import.Kind, folder: false);
            var material = NewMaterial(auditId, import.ParentId, user.UserId, folder: false);
            AuditMaterials.SetMetadata(material, row, access.Key, metadata);
            if (await materials.Entries(auditId).AnyAsync(m => m.NameIndex == material.NameIndex, token))
                return Results.Conflict("A material with this name exists in the folder.");
            var version = await AuditExportContainer.TransferAsync(
                (plain, abort) => AuditCryptography.DecryptAsync(file.Body, plain, importHeader.Key, importHeader.Version,
                    importHeader.KeyId, importHeader.Size, abort),
                (plain, abort) => materials.WriteVersionAsync(row, material, 1, plain, importHeader.Size, access.Key, user.UserId, abort),
                token);
            row.ItemCount++;
            row.UsedBytes += version.Size;
            if (await reader.ReadNextSectionAsync(token) is not null)
            {
                store.Delete(auditId, version.Id);
                return Results.BadRequest();
            }
            db.AddRange(material, version);
            if (!await CommitAsync(row, db, token))
            {
                store.Delete(auditId, version.Id);
                return ConcurrentChange();
            }
            await sessions.TouchAsync(access.Session, token);
            LogTransfer(context, "audit_container_imported", user.UserId, material.Id, orgId);
            return Results.Ok(AuditMaterials.ToDto(material, metadata, version));
        }
        catch (Exception error) when (error is CryptographicException or EndOfStreamException or InvalidDataException)
        {
            return Results.BadRequest("The encrypted export is damaged or its password is incorrect.");
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<IResult> ZipAsync(Guid orgId, Guid auditId, ZipRequest request, ICurrentUserContext user,
        HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials, AuditObjectStore store,
        AuditSessionCache cache, IPasswordHasher hasher, IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, false, user, db, token) ||
            !await user.HasPermissionAsync(orgId, "audit-export", true, auditId)) return Results.Forbid();
        if (request.Plaintext && (!options.Value.AllowPlainZip || !request.ConfirmPlaintext ||
            !await user.HasPermissionAsync(orgId, "audit-export-plain", true, auditId))) return Results.Forbid();
        if (!request.WholeRepository && request.MaterialIds is not { Length: > 0 and <= 5000 }) return Results.BadRequest();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var failure = await ConfirmAsync(auditId, user.UserId, request.AuditPassword, request.AccountPassword,
            access, db, cache, hasher, token);
        if (failure is not null) return failure;
        if (!store.TryBeginExport()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        try
        {
            var entries = await ReadArchiveEntriesAsync(auditId, request, row, access.Key, materials, token);
            if (entries is null) return Results.NotFound();
            await sessions.TouchAsync(access.Session, token);
            LogTransfer(context, request.Plaintext ? "audit_plaintext_zip_export" : "audit_encrypted_zip_export", user.UserId, auditId, orgId);
            return await StreamAsync(context, "audit.zip", "application/zip", false,
                (output, abort) => WriteZipAsync(output, entries, request.Plaintext ? null : request.AuditPassword,
                    request.IncludeManifest, materials, access.Key, abort), token);
        }
        finally { store.EndExport(); }
    }

    private static async Task<IResult> ChangePasswordAsync(Guid orgId, Guid auditId, ChangePasswordRequest request,
        HttpContext context, ICurrentUserContext user, AppDbContext db, AuditSessions sessions, AuditKeys keys,
        AuditSessionCache cache, IPasswordHasher hasher, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token) ||
            !await user.HasPermissionAsync(orgId, "audit-security", true, auditId)) return Results.Forbid();
        if (!AuditKeys.ValidPassword(request.NewPassword) || request.NewPassword != request.Confirmation ||
            request.NewPassword == request.AuditPassword || request.NewPassword == request.AccountPassword)
            return Results.BadRequest("Choose and confirm a different audit password.");
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var failure = await ConfirmAsync(auditId, user.UserId, request.AuditPassword, request.AccountPassword,
            access, db, cache, hasher, token);
        if (failure is not null) return failure;
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        using (var permit = AuditKeys.TryBeginDerivation())
        {
            if (permit is null) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            keys.Wrap(row, request.NewPassword!, access.Key);
        }
        row.Generation = Guid.NewGuid();
        if (!await CommitAsync(row, db, token)) return ConcurrentChange();
        var stale = db.AuditUnlockSessions.Where(s => s.AuditId == auditId && s.Generation != row.Generation);
        var ids = await stale.Select(s => s.Id).ToArrayAsync(token);
        await stale.ExecuteDeleteAsync(token);
        foreach (var id in ids) await cache.DeleteAsync(id);
        LogTransfer(context, "audit_password_changed", user.UserId, auditId, orgId);
        return Results.NoContent();
    }

    private static async Task<IResult?> ConfirmAsync(Guid auditId, Guid userId, string? password, string? accountPassword,
        AuditKeyLease access, AppDbContext db, AuditSessionCache cache, IPasswordHasher? hasher, CancellationToken token)
    {
        if (!AuditKeys.ValidPassword(password) || hasher is not null && accountPassword is not { Length: > 0 and <= 1024 })
            return Results.BadRequest("Enter the required passwords.");
        if (!await cache.PermitUnlockAsync(auditId, userId)) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        using var permit = AuditKeys.TryBeginDerivation();
        if (permit is null) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        if (hasher is not null)
        {
            var account = await db.Users.Where(u => u.Id == userId).Select(u => new { u.PasswordHash, u.PasswordSalt }).SingleAsync(token);
            if (!hasher.Verify(accountPassword!, account.PasswordHash, account.PasswordSalt))
                return Results.BadRequest("Password confirmation failed.");
        }
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var proof = AuditKeys.Unlock(row, password!);
        if (proof is null) return Results.BadRequest("Password confirmation failed.");
        try { return CryptographicOperations.FixedTimeEquals(proof, access.Key) ? null : Locked(); }
        finally { CryptographicOperations.ZeroMemory(proof); }
    }

    private static async Task<FileTarget?> FileAsync(AppDbContext db, AuditMaterials materials, AuditKeyLease access,
        Guid materialId, Guid? versionId, CancellationToken token)
    {
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return null;
        var item = await materials.Entries(row.AuditId).AsNoTracking()
            .SingleOrDefaultAsync(m => m.Id == materialId && !m.IsFolder, token);
        if (item is null) return null;
        var versions = materials.Versions(row.AuditId, materialId).AsNoTracking();
        if (versionId is not null) versions = versions.Where(v => v.Id == versionId);
        var version = await versions.OrderByDescending(v => v.Number).FirstOrDefaultAsync(token);
        return version is null ? null : new(version, AuditMaterials.ReadMetadata(item, row, access.Key));
    }

    private static async Task<IResult> StreamAsync(HttpContext context, string fileName, string mime, bool inline,
        Func<Stream, CancellationToken, Task> write, CancellationToken token)
    {
        var disposition = new ContentDispositionHeaderValue(inline ? "inline" : "attachment");
        disposition.SetHttpFileName(fileName);
        context.Response.Headers.ContentDisposition = disposition.ToString();
        context.Response.Headers.XContentTypeOptions = "nosniff";
        context.Response.ContentType = mime;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromHours(1));
            await write(context.Response.Body, timeout.Token);
            return Results.Empty;
        }
        catch (Exception error) when (error is CryptographicException or IOException or OperationCanceledException or SharpZipBaseException)
        {
            if (context.Response.HasStarted) { context.Abort(); return Results.Empty; }
            context.Response.Headers.Remove(HeaderNames.ContentDisposition);
            context.Response.ContentType = null;
            return Results.Conflict("The audit transfer could not be completed.");
        }
    }

    private static async Task WriteVerifiedAsync(AuditMaterials materials, AuditMaterialVersion version, byte[] key,
        Stream output, CancellationToken token)
    {
        if (!await materials.CopyPlaintextAsync(version, key, output, token))
            throw new CryptographicException("The audit material failed verification.");
    }

    private static void LogTransfer(HttpContext context, string action, Guid user, Guid resource, Guid organization) =>
        context.RequestServices.GetRequiredService<ISecurityAuditLogger>().SensitiveResourceAccessed(action, user, resource, organization);

    private static string? PreviewMime(string name, byte[] prefix) => Path.GetExtension(name).ToLowerInvariant() switch
    {
        ".pdf" when prefix.AsSpan().StartsWith("%PDF-"u8) => "application/pdf",
        ".png" when prefix.AsSpan().StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) => "image/png",
        ".jpg" or ".jpeg" when prefix.AsSpan().StartsWith(new byte[] { 255, 216, 255 }) => "image/jpeg",
        ".gif" when prefix.AsSpan().StartsWith("GIF87a"u8) || prefix.AsSpan().StartsWith("GIF89a"u8) => "image/gif",
        ".webp" when prefix.Length >= 12 && prefix.AsSpan(0, 4).SequenceEqual("RIFF"u8) &&
            prefix.AsSpan(8, 4).SequenceEqual("WEBP"u8) => "image/webp",
        ".txt" or ".md" or ".markdown" or ".json" or ".csv" or ".log" or ".html" or ".htm" or ".js" or ".svg" => "text/plain; charset=utf-8",
        _ => null,
    };

    private sealed class PrefixReadException : Exception;
    private sealed class PreviewProbe : MemoryStream
    {
        public byte[] Prefix { get; private set; } = [];
        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
        {
            Prefix = buffer[..Math.Min(buffer.Length, 16)].ToArray();
            throw new PrefixReadException();
        }
    }

    private sealed record FileTarget(AuditMaterialVersion Version, MaterialMetadata Metadata);
    private sealed record ImportInput(string? Name, string? Kind, Guid? ParentId, string? ExportPassword);
    private sealed record TransferRequest(string? Mode, string? AuditPassword, Guid? VersionId);
    private sealed record ZipRequest(string? AuditPassword, string? AccountPassword, bool Plaintext, bool ConfirmPlaintext,
        bool IncludeManifest, bool WholeRepository, Guid[]? MaterialIds);
    private sealed record ChangePasswordRequest(string? AuditPassword, string? AccountPassword, string? NewPassword, string? Confirmation);
}
