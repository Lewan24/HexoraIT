namespace HexoraITApi.Domain.Entities;

public sealed class AuditShareLink
{
    public Guid Id { get; set; }
    public Guid AuditId { get; set; }
    public OrganizationAudit Audit { get; set; } = null!;
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string PublicTitle { get; set; } = "";
    public string PublicDescription { get; set; } = "";
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool Enabled { get; set; }
    public bool Revoked { get; set; }
    public bool Preview { get; set; }
    public bool Download { get; set; }
    public bool Archive { get; set; }
    public int? DownloadLimit { get; set; }
    public int DownloadsUsed { get; set; }
    public string[] AllowedIps { get; set; } = [];
    public string? DenialRedirect { get; set; }
    public byte[] Salt { get; set; } = [];
    public int Iterations { get; set; }
    public byte[] WrappedKey { get; set; } = [];
    public Guid Generation { get; set; }
    public Guid Revision { get; set; }
    public List<AuditShareEntry> Entries { get; set; } = [];
}

public sealed class AuditShareEntry
{
    public Guid Id { get; set; }
    public Guid LinkId { get; set; }
    public Guid MaterialId { get; set; }
    public Guid? ParentId { get; set; }
    public Guid? VersionId { get; set; }
    public AuditMaterialVersion? Version { get; set; }
    public byte[] Metadata { get; set; } = [];
    public byte[]? WrappedKey { get; set; }
}

public sealed class AuditShareSession
{
    public Guid Id { get; set; }
    public Guid LinkId { get; set; }
    public AuditShareLink Link { get; set; } = null!;
    public Guid Generation { get; set; }
    public byte[] TokenHash { get; set; } = [];
    public DateTime ExpiresAt { get; set; }
    public string Address { get; set; } = "";
}

public sealed class AuditShareRate
{
    public string Key { get; set; } = "";
    public DateTime ExpiresAt { get; set; }
    public int Count { get; set; }
}

public sealed class AuditShareBlock
{
    public Guid LinkId { get; set; }
    public string Address { get; set; } = "";
    public int Failures { get; set; }
    public DateTime WindowEndsAt { get; set; }
    public DateTime? BlockedAt { get; set; }
    public DateTime? BlockedUntil { get; set; }
    public bool Permanent { get; set; }
    public string Reason { get; set; } = "";
}

public sealed class AuditShareEvent
{
    public long Id { get; set; }
    public Guid LinkId { get; set; }
    public Guid? SessionId { get; set; }
    public Guid? EntryId { get; set; }
    public Guid? ActorId { get; set; }
    public string Address { get; set; } = "";
    public string? TargetAddress { get; set; }
    public string UserAgent { get; set; } = "";
    public string Action { get; set; } = "";
    public string Outcome { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

public sealed class AuditShareDaily
{
    public Guid LinkId { get; set; }
    public DateOnly Day { get; set; }
    public string Action { get; set; } = "";
    public string Outcome { get; set; } = "";
    public long Count { get; set; }
}
