using System.Security.Cryptography;
using System.Text.Json;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using ICSharpCode.SharpZipLib.Zip;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static async Task<ArchiveEntry[]?> ReadArchiveEntriesAsync(Guid auditId, ZipRequest request, AuditKey row,
        byte[] key, AuditMaterials materials, CancellationToken token)
    {
        var entries = await materials.Entries(auditId).AsNoTracking()
            .Select(m => new { Material = m, Latest = m.Versions.OrderByDescending(v => v.Number).FirstOrDefault() })
            .ToListAsync(token);
        var byId = entries.ToDictionary(m => m.Material.Id);
        var byParent = entries.ToLookup(m => m.Material.ParentId);
        var selected = new HashSet<Guid>();
        if (request.WholeRepository) selected.UnionWith(byId.Keys);
        else
        {
            var pending = new Queue<Guid>(request.MaterialIds!);
            while (pending.TryDequeue(out var id))
            {
                if (!byId.ContainsKey(id)) return null;
                if (!selected.Add(id)) continue;
                foreach (var child in byParent[id]) pending.Enqueue(child.Material.Id);
            }
        }

        var names = new Dictionary<Guid, string>();
        var archive = new List<ArchiveEntry>();
        foreach (var id in selected)
        {
            var entry = byId[id];
            var visited = new HashSet<Guid>();
            var segments = new Stack<string>();
            for (Guid? next = id; next is { } parent; next = byId[parent].Material.ParentId)
            {
                if (!visited.Add(parent)) throw new InvalidDataException("A folder relationship is invalid.");
                if (!names.TryGetValue(parent, out var name))
                {
                    name = AuditMaterials.ReadMetadata(byId[parent].Material, row, key).Name;
                    names.Add(parent, name);
                }
                if (!SafeArchiveSegment(name)) throw new InvalidDataException("An audit material has an unsafe archive name.");
                segments.Push(name);
            }
            var path = string.Join('/', segments);
            if (path.Length > 4096) throw new InvalidDataException("An archive path is too long.");
            archive.Add(new(path, entry.Latest, entry.Material.IsFolder));
        }

        return archive.OrderBy(entry => entry.Name, StringComparer.Ordinal).ToArray();
    }

    private static bool SafeArchiveSegment(string name)
    {
        if (name.Length == 0 || name is "." or ".." || name.EndsWith('.') || name.EndsWith(' ') ||
            name.Any(ch => ch is '/' or '\\' or ':' or '<' or '>' or '"' or '|' or '?' or '*' || char.IsControl(ch))) return false;
        var stem = name.Split('.', 2)[0].ToUpperInvariant();
        return stem is not ("CON" or "PRN" or "AUX" or "NUL") &&
            !(stem.Length == 4 && (stem.StartsWith("COM", StringComparison.Ordinal) || stem.StartsWith("LPT", StringComparison.Ordinal)) &&
                stem[3] is >= '0' and <= '9' or '\u00B9' or '\u00B2' or '\u00B3');
    }

    private static async Task WriteZipAsync(Stream output, ArchiveEntry[] entries, string? password,
        bool manifest, AuditMaterials materials, byte[] key, CancellationToken token)
        => await WriteZipCoreAsync(output, entries, password, manifest,
            (version, stream, abort) => WriteVerifiedAsync(materials, version, key, stream, abort), token);

    private static async Task WriteZipCoreAsync(Stream output, ArchiveEntry[] entries, string? password, bool manifest,
        Func<AuditMaterialVersion, Stream, CancellationToken, Task> write, CancellationToken token)
    {
        using var zip = new ZipOutputStream(output) { IsStreamOwner = false, UseZip64 = UseZip64.Dynamic };
        foreach (var entry in entries)
        {
            if (entry.Folder)
            {
                zip.Password = null;
                await zip.PutNextEntryAsync(new ZipEntry(entry.Name + "/") { Size = 0, IsUnicodeText = true }, token);
            }
            else
            {
                if (entry.Version is not { } version) throw new CryptographicException("An audit file has no version.");
                zip.Password = password;
                await zip.PutNextEntryAsync(new ZipEntry(entry.Name)
                {
                    AESKeySize = password is null ? 0 : 256,
                    Size = version.Size,
                    IsUnicodeText = true,
                }, token);
                await write(version, zip, token);
            }
            await zip.CloseEntryAsync(token);
        }
        if (manifest)
        {
            var name = "manifest.json";
            for (var suffix = 1; entries.Any(entry => entry.Name.Equals(name, StringComparison.OrdinalIgnoreCase)); suffix++)
                name = $"manifest-{suffix}.json";
            var bytes = JsonSerializer.SerializeToUtf8Bytes(new
            {
                GeneratedAt = DateTime.UtcNow,
                Files = entries.Where(entry => entry.Version is not null).Select(entry =>
                    new { entry.Name, Sha256 = Convert.ToHexString(entry.Version!.Sha256) }),
            }, RequestJson);
            try
            {
                zip.Password = password;
                await zip.PutNextEntryAsync(new ZipEntry(name)
                {
                    AESKeySize = password is null ? 0 : 256, Size = bytes.Length, IsUnicodeText = true,
                }, token);
                await zip.WriteAsync(bytes, token);
                await zip.CloseEntryAsync(token);
            }
            finally { CryptographicOperations.ZeroMemory(bytes); }
        }
        await zip.FinishAsync(token);
    }

    private sealed record ArchiveEntry(string Name, AuditMaterialVersion? Version, bool Folder);
}
