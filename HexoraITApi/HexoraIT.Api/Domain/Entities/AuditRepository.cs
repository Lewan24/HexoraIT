namespace HexoraITApi.Domain.Entities;

public sealed class AuditKey
{
    public Guid AuditId { get; set; }
    public OrganizationAudit Audit { get; set; } = null!;
    public Guid KeyId { get; set; }
    public Guid Generation { get; set; }
    public byte[] Salt { get; set; } = [];
    public int Iterations { get; set; }
    public byte[] WrappedKey { get; set; } = [];
    public long UsedBytes { get; set; }
    public int ItemCount { get; set; }
    public Guid Revision { get; set; }
}

public sealed class AuditMaterial
{
    public Guid AuditId { get; set; }
    public Guid Id { get; set; }
    public Guid? ParentId { get; set; }
    public bool IsFolder { get; set; }
    public byte[] NameIndex { get; set; } = [];
    public byte[] Metadata { get; set; } = [];
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public List<AuditMaterialVersion> Versions { get; set; } = [];
}

public sealed class AuditMaterialVersion
{
    public Guid Id { get; set; }
    public Guid AuditId { get; set; }
    public Guid MaterialId { get; set; }
    public AuditMaterial Material { get; set; } = null!;
    public int Number { get; set; }
    public long Size { get; set; }
    public byte[] Sha256 { get; set; } = [];
    public byte[] WrappedKey { get; set; } = [];
    public Guid KeyId { get; set; }
    public DateTime CreatedAt { get; set; }
    public Guid CreatedBy { get; set; }
}

public sealed class AuditUnlockSession
{
    public Guid Id { get; set; }
    public Guid AuditId { get; set; }
    public Guid UserId { get; set; }
    public Guid LoginId { get; set; }
    public Guid Generation { get; set; }
    public bool CanWrite { get; set; }
    public byte[] TokenHash { get; set; } = [];
    public DateTime CreatedAt { get; set; }
    public DateTime LastUsedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime AbsoluteExpiry { get; set; }
}

public sealed class AuditRevokedLogin
{
    public Guid Id { get; set; }
    public DateTime ExpiresAt { get; set; }
}
