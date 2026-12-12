using System.IO.Pipelines;
using System.Security.Cryptography;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static async Task<IResult> CopyAsync(Guid orgId, Guid auditId, Guid materialId, MaterialInput input,
        ICurrentUserContext user, HttpContext context, AppDbContext db, AuditSessions sessions, AuditMaterials materials,
        AuditObjectStore store, IOptions<AuditRepositoryOptions> options, CancellationToken token)
    {
        if (!await AuthorizedAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token, requireWrite: true);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var entries = await materials.Entries(auditId).AsNoTracking().ToListAsync(token);
        var original = entries.FirstOrDefault(e => e.Id == materialId);
        if (original is null) return Results.NotFound();
        if (!await materials.IsValidParentAsync(auditId, input.ParentId, original.Id, token)) return Results.BadRequest();

        var descendants = entries.ToLookup(e => e.ParentId);
        var copies = new Dictionary<Guid, AuditMaterial>();
        var candidates = new Queue<AuditMaterial>();
        candidates.Enqueue(original);
        MaterialMetadata? rootMetadata = null;
        while (candidates.TryDequeue(out var current))
        {
            var parent = current.Id == materialId ? input.ParentId : copies[current.ParentId!.Value].Id;
            var copy = NewMaterial(auditId, parent, user.UserId, current.IsFolder);
            var metadata = AuditMaterials.ReadMetadata(current, row, access.Key);
            if (current.Id == materialId)
            {
                rootMetadata = AuditMaterials.Normalize(input.Name ?? metadata.Name, metadata.Description, metadata.Kind, current.IsFolder);
                metadata = rootMetadata;
            }
            AuditMaterials.SetMetadata(copy, row, access.Key, metadata);
            copies.Add(current.Id, copy);
            foreach (var child in descendants[current.Id]) candidates.Enqueue(child);
        }
        var root = copies[materialId];
        if (row.ItemCount + copies.Count > options.Value.MaxItems) return Results.Conflict("The audit repository item limit was reached.");
        if (await materials.Entries(auditId).AnyAsync(m => m.NameIndex == root.NameIndex, token))
            return Results.Conflict("A material with this name exists in the folder.");

        var originals = await db.AuditMaterialVersions.AsNoTracking().Where(v => v.AuditId == auditId)
            .GroupBy(v => v.MaterialId).Select(group => group.OrderByDescending(v => v.Number).First()).ToListAsync(token);
        var planned = originals.Where(v => copies.ContainsKey(v.MaterialId)).ToArray();
        var size = planned.Sum(v => v.Size);
        if (size > options.Value.MaxRepositoryBytes - row.UsedBytes)
            return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!store.TryBeginTransfer()) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        var created = new List<AuditMaterialVersion>();
        var saving = false;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromHours(1));
            foreach (var source in planned)
            {
                var copy = await CopyVersionAsync(source, copies[source.MaterialId], row, access.Key, user.UserId, materials, store, timeout.Token);
                created.Add(copy);
            }
            row.ItemCount += copies.Count;
            row.UsedBytes += size;
            db.AuditMaterials.AddRange(copies.Values);
            db.AuditMaterialVersions.AddRange(created);
            saving = true;
            if (!await CommitAsync(row, db, token))
            {
                foreach (var copy in created) store.Delete(auditId, copy.Id);
                return ConcurrentChange();
            }
            await sessions.TouchAsync(access.Session, token);
            return Results.Ok(AuditMaterials.ToDto(root, rootMetadata!, created.SingleOrDefault(v => v.MaterialId == root.Id)));
        }
        catch when (!saving)
        {
            foreach (var copy in created) store.Delete(auditId, copy.Id);
            throw;
        }
        finally { store.EndTransfer(); }
    }

    private static async Task<AuditMaterialVersion> CopyVersionAsync(AuditMaterialVersion source, AuditMaterial target,
        AuditKey row, byte[] key, Guid user, AuditMaterials materials, AuditObjectStore store, CancellationToken token)
    {
        var pipe = new Pipe();
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(token);
        var read = PumpAsync();
        AuditMaterialVersion? copy = null;
        try
        {
            using var stream = pipe.Reader.AsStream(leaveOpen: true);
            copy = await materials.WriteVersionAsync(row, target, 1, stream, source.Size, key, user, linked.Token);
            await read;
            return copy;
        }
        catch
        {
            linked.Cancel();
            if (copy is not null) store.Delete(row.AuditId, copy.Id);
            throw;
        }
        finally
        {
            await pipe.Reader.CompleteAsync();
            try { await read; }
            catch { /* The owning operation already observed the error. */ }
        }

        async Task PumpAsync()
        {
            try
            {
                using var output = pipe.Writer.AsStream(leaveOpen: true);
                if (!await materials.CopyPlaintextAsync(source, key, output, linked.Token))
                    throw new CryptographicException("The source material failed verification.");
                await pipe.Writer.CompleteAsync();
            }
            catch (Exception error)
            {
                await pipe.Writer.CompleteAsync(error);
                throw;
            }
        }
    }
}
