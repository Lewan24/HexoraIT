using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.AuditRepository;

internal sealed record MaterialMetadata(string Name, string Description, string Kind);
internal sealed record AuditMaterialDto(Guid Id, Guid? ParentId, bool IsFolder, string Name, string Description, string Kind,
    DateTime CreatedAt, DateTime UpdatedAt, Guid CreatedBy, Guid? VersionId, int? Version, long? Size, string? Author = null);
internal sealed record AuditVersionDto(Guid Id, int Number, long Size, DateTime CreatedAt, string? Author);

internal sealed class AuditMaterials(AppDbContext db, AuditObjectStore store)
{
    internal static readonly string[] Kinds =
    [
        "evidence", "technical", "screenshot", "report", "auditee", "authorization", "configuration", "scan", "other",
    ];

    public IQueryable<AuditMaterial> Entries(Guid auditId) => db.AuditMaterials.Where(a => a.AuditId == auditId);
    public IQueryable<AuditMaterialVersion> Versions(Guid auditId, Guid item) =>
        db.AuditMaterialVersions.Where(a => a.AuditId == auditId && a.MaterialId == item);

    public static MaterialMetadata Normalize(string? name, string? description, string? kind, bool folder)
    {
        name = FileUploadSecurity.NormalizeFileName(name ?? "");
        if (name.EndsWith('.') || name.Any(ch => ch is '<' or '>' or ':' or '"' or '|' or '?' or '*') ||
            name is "." or ".." || (description?.Length ?? 0) > 4000 ||
            !folder && !Kinds.Contains(kind ?? "other", StringComparer.Ordinal))
            throw new InvalidDataException("Invalid material name, description or type.");
        return new(name, description?.Trim() ?? "", folder ? "folder" : kind ?? "other");
    }

    public static byte[] Index(byte[] key, Guid? parent, string name)
    {
        var normalized = name.Normalize(NormalizationForm.FormKC).ToUpperInvariant();
        var input = Encoding.UTF8.GetBytes($"audit-name-index-v1/{parent:D}/{normalized}");
        try { return HMACSHA256.HashData(key, input); }
        finally { CryptographicOperations.ZeroMemory(input); }
    }

    public static void SetMetadata(AuditMaterial material, AuditKey row, byte[] key, MaterialMetadata metadata)
    {
        var plain = JsonSerializer.SerializeToUtf8Bytes(metadata);
        try
        {
            material.Metadata = AuditCryptography.Protect(key, plain,
                AuditCryptography.Context(3, material.AuditId, material.Id, row.KeyId));
            material.NameIndex = Index(key, material.ParentId, metadata.Name);
        }
        finally { CryptographicOperations.ZeroMemory(plain); }
    }

    public static MaterialMetadata ReadMetadata(AuditMaterial material, AuditKey row, byte[] key)
    {
        var plain = AuditCryptography.Unprotect(key, material.Metadata,
            AuditCryptography.Context(3, material.AuditId, material.Id, row.KeyId));
        try { return JsonSerializer.Deserialize<MaterialMetadata>(plain)!; }
        finally { CryptographicOperations.ZeroMemory(plain); }
    }

    public static AuditMaterialDto ToDto(AuditMaterial material, MaterialMetadata meta, AuditMaterialVersion? version) =>
        new(material.Id, material.ParentId, material.IsFolder, meta.Name, meta.Description, meta.Kind,
            material.CreatedAt, material.UpdatedAt, material.CreatedBy, version?.Id, version?.Number, version?.Size);

    public async Task<bool> IsValidParentAsync(Guid auditId, Guid? parent, Guid? material, CancellationToken token)
    {
        if (parent is null) return true;
        var folders = await Entries(auditId).AsNoTracking().Where(a => a.IsFolder)
            .Select(a => new { a.Id, a.ParentId }).ToDictionaryAsync(a => a.Id, a => a.ParentId, token);
        var visited = new HashSet<Guid>();
        while (parent is { } id)
        {
            if (id == material || !visited.Add(id) || !folders.TryGetValue(id, out parent)) return false;
        }
        return true;
    }

    public async Task<AuditMaterialVersion> WriteVersionAsync(AuditKey row, AuditMaterial item, int number, Stream input,
        long size, byte[] auditKey, Guid user, CancellationToken token)
    {
        var version = new AuditMaterialVersion
        {
            Id = Guid.NewGuid(), AuditId = row.AuditId, MaterialId = item.Id, Number = number,
            KeyId = row.KeyId, Size = size, CreatedBy = user, CreatedAt = DateTime.UtcNow,
        };
        var fileKey = RandomNumberGenerator.GetBytes(AuditCryptography.KeySize);
        try
        {
            version.WrappedKey = AuditCryptography.Protect(auditKey, fileKey,
                AuditCryptography.Context(2, row.AuditId, version.Id, version.KeyId));
            version.Sha256 = await store.WriteAsync(row.AuditId, version.Id, version.KeyId, fileKey, input, size, token);
            return version;
        }
        finally { CryptographicOperations.ZeroMemory(fileKey); }
    }

    public async Task<bool> CopyPlaintextAsync(AuditMaterialVersion version, byte[] auditKey, Stream output,
        CancellationToken token)
    {
        var key = AuditCryptography.Unprotect(auditKey, version.WrappedKey,
            AuditCryptography.Context(2, version.AuditId, version.Id, version.KeyId));
        try { return await CopyWithFileKeyAsync(version, key, output, token); }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    public async Task<bool> CopyWithFileKeyAsync(AuditMaterialVersion version, byte[] key, Stream output, CancellationToken token)
    {
        await using var input = store.Open(version.AuditId, version.Id);
        var actual = await AuditCryptography.DecryptAsync(input, output, key,
            version.Id, version.KeyId, version.Size, token);
        return CryptographicOperations.FixedTimeEquals(actual, version.Sha256);
    }
}
