namespace HexoraITApi.Domain.Entities;

public sealed class AuditActivityChain
{
    public Guid AuditId { get; set; }
    public long LastSequence { get; set; }
    public byte[] LastHash { get; set; } = new byte[32];
    public long RetainedSequence { get; set; }
    public byte[] RetainedHash { get; set; } = new byte[32];
}

public sealed class AuditActivityEntry
{
    public Guid AuditId { get; set; }
    public long Sequence { get; set; }
    public DateTime At { get; set; }
    public Guid? ActorId { get; set; }
    public Guid? ResourceId { get; set; }
    public Guid? PublicLinkId { get; set; }
    public string Operation { get; set; } = "";
    public string Outcome { get; set; } = "";
    public int StatusCode { get; set; }
    public byte[] PreviousHash { get; set; } = [];
    public byte[] Hash { get; set; } = [];
}
