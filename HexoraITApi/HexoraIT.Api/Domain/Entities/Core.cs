namespace HexoraITApi.Domain.Entities;

public enum AssetCriticality { Unspecified, Low, Medium, High, Critical }

public sealed class AssetPhoto
{
    public Guid AssetId { get; set; }
    public Guid Id { get; set; }
    public byte[] Content { get; set; } = [];
}

public class Asset : BaseEntity
{
    public List<Guid> PhotoIds { get; set; } = [];
    public string? RackSet { get; set; }
    public int? RackPosition { get; set; }
    public int? PortsPerSection { get; set; }
    public int? PortsPerRow { get; set; }
    public string Name { get; set; } = "";
    public bool ManagedSwitch { get; set; }
    public int HardwareVersion { get; set; }
    public List<DevicePort> Ports { get; set; } = [];
    public List<RackPanel> Panels { get; set; } = [];
    public int? RackUnits { get; set; }
    public AssetType Type { get; set; }
    public AssetStatus Status { get; set; }
    public List<InventoryField> Specifications { get; set; } = [];
    public Guid? LocationId { get; set; }
    public string? OriginalLocation { get; set; }
    public string Location { get; set; } = "";
    public string Owner { get; set; } = "";
    public string TechnicalOwner { get; set; } = "";
    public AssetCriticality Criticality { get; set; }
    public string Ip { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
    public bool Starred { get; set; }
    public List<string> Tags { get; set; } = [];
    public string Notes { get; set; } = "";
    public string? Serial { get; set; }
}

public class PasswordEntry : BaseEntity
{
    public Guid? FolderId { get; set; }
    public DateTime? DeletedAt { get; set; }
    public string Name { get; set; } = "";
    public string Username { get; set; } = "";
    public byte[] EncryptedPassword { get; set; } = [];
    public string Category { get; set; } = "";
    public List<string> Tags { get; set; } = [];
    public DateTime UpdatedAt { get; set; }
    public PasswordStrength Strength { get; set; }
    public bool Starred { get; set; }
    public string Notes { get; set; } = "";
}

public sealed class PasswordFolder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid? ParentId { get; set; }
    public string Name { get; set; } = "";
}

public class Subnet : BaseEntity
{
    public long SyncRevision { get; set; }
    public string Name { get; set; } = "";
    public string Cidr { get; set; } = "";
    public string? DhcpStart { get; set; }
    public string? DhcpEnd { get; set; }
    public int? Vlan { get; set; }
    public SubnetType Type { get; set; }
    public string Gateway { get; set; } = "";
    public string Dns { get; set; } = "";
    public string Description { get; set; } = "";
    public List<IPEntry> Ips { get; set; } = [];
}

public class IPEntry : IOrderedRecord
{
    public int? SortIndex { get; set; }
    public bool IsAutoManaged { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SubnetId { get; set; }
    public Subnet Subnet { get; set; } = null!;
    public string Ip { get; set; } = "";
    public string Label { get; set; } = "";
    public IPEntryStatus Status { get; set; }
    public Guid? AssetId { get; set; }
    public string? PlainText { get; set; }
    public string Notes { get; set; } = "";
}

public class License : BaseEntity
{
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public LicenseCategory Category { get; set; }
    public LicenseType Type { get; set; }
    public int Seats { get; set; }
    public int SeatsUsed { get; set; }
    public DateOnly PurchaseDate { get; set; }
    public DateOnly ExpiryDate { get; set; }
    public decimal Cost { get; set; }
    public string Currency { get; set; } = "";
    public string LicenseKey { get; set; } = ""; // TODO: Add encryption here
    public string Notes { get; set; } = "";
    public bool Starred { get; set; }
    public LicenseStatus Status { get; set; }
}

public class Contact : BaseEntity
{
    public string Name { get; set; } = "";
    public string Company { get; set; } = "";
    public string Role { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Email { get; set; } = "";
    public string Description { get; set; } = "";
    public List<string> Tags { get; set; } = [];
    public bool Starred { get; set; }
}

public class Contract : BaseEntity
{
    public ExternalService? Service { get; set; }
    public List<ServiceRenewal> Renewals { get; set; } = [];
    public int ServiceVersion { get; set; }
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public ContractCategory Category { get; set; }
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public decimal Value { get; set; }
    public string Currency { get; set; } = "";
    public bool AutoRenew { get; set; }
    public string Notes { get; set; } = "";
    public bool Starred { get; set; }
    public ContractStatus Status { get; set; }
    
    public string? DocumentName { get; set; }
    public string? DocumentMimeType { get; set; }
    public long? DocumentSize { get; set; }
    public string? DocumentBlobPath { get; set; }
}

public class Plan : BaseEntity, IAssetLinks
{
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public Priority Priority { get; set; }
    public PlanStatus Status { get; set; }
    public DateOnly TargetDate { get; set; }
    public List<string> Tags { get; set; } = [];
    public List<Guid> AssetIds { get; set; } = [];
    public List<Guid> SubnetIds { get; set; } = [];
    public decimal? EstimatedHours { get; set; }
    public decimal EstimatedCost { get; set; }
    public DateTime CreatedAt { get; set; }
}

public interface IAssetLinks
{
    Guid OrganizationId { get; }
    List<Guid> AssetIds { get; set; }
}

public sealed class IncidentPhoto
{
    public Guid IncidentId { get; set; }
    public Guid Id { get; set; }
    public byte[] Content { get; set; } = [];
}

public class Incident : BaseEntity, IAssetLinks
{
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime? CreatedAt { get; set; }
    public bool ClientEditLocked { get; set; }
    public List<Guid> PhotoIds { get; set; } = [];
    public string Title { get; set; } = "";
    public IncidentSeverity Severity { get; set; }
    public IncidentStatus Status { get; set; }
    public string Description { get; set; } = "";
    public string Resolution { get; set; } = "";
    public List<string> AffectedSystems { get; set; } = [];
    public List<Guid> AssetIds { get; set; } = [];
    public DateTime OccurredAt { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public List<string> Tags { get; set; } = [];
}

public class KnowledgeArticle : BaseEntity, IAssetLinks
{
    public string Owner { get; set; } = "";
    public string State { get; set; } = "published";
    public int? ReviewDays { get; set; }
    public DateOnly? NextReview { get; set; }
    public DateTime? VerifiedAt { get; set; }
    public bool RequiresReview { get; set; }
    public int Version { get; set; } = 1;
    public Guid ChangeToken { get; set; }
    public List<ProcedureStep> Steps { get; set; } = [];
    public List<Guid> AssetIds { get; set; } = [];
    public string Title { get; set; } = "";
    public string Category { get; set; } = "";
    public string Content { get; set; } = "";
    public List<string> Tags { get; set; } = [];
    public DateTime UpdatedAt { get; set; }
    public bool Starred { get; set; }
}

public sealed class TaskPhoto
{
    public Guid TaskId { get; set; }
    public Guid Id { get; set; }
    public byte[] Content { get; set; } = [];
}

public class WorkTask : BaseEntity, IAssetLinks
{
    public List<Guid> PhotoIds { get; set; } = [];
    public bool ClientEditLocked { get; set; }
    public List<Guid> AssetIds { get; set; } = [];
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public Priority Priority { get; set; }
    public WorkTaskStatus Status { get; set; }
    public string Assignee { get; set; } = "";
    public DateOnly DueDate { get; set; }
    public List<string> Tags { get; set; } = [];
    public DateTime CreatedAt { get; set; }
    
    public Guid? ProjectId { get; set; }
    public Project? Project { get; set; }
}

public class Group : BaseEntity
{
    public string Name { get; set; } = "";
    public GroupType Type { get; set; }
    public string Description { get; set; } = "";
    public string Purpose { get; set; } = "";
    public List<string> Members { get; set; } = [];
    public List<Guid> LinkedAssets { get; set; } = [];
    public List<string> Tags { get; set; } = [];
    public DateTime CreatedAt { get; set; }
}

public class WarrantyItem : BaseEntity
{
    public string Name { get; set; } = "";
    public string Vendor { get; set; } = "";
    public string SerialNumber { get; set; } = "";
    public DateOnly PurchaseDate { get; set; }
    public DateOnly WarrantyEndDate { get; set; }
    public WarrantyType WarrantyType { get; set; }
    public string ContactName { get; set; } = "";
    public string ContactPhone { get; set; } = "";
    public string ContactEmail { get; set; } = "";
    public string Notes { get; set; } = "";
    public Guid? AssetId { get; set; }
    public bool Starred { get; set; }
    public WarrantyStatus Status { get; set; }
    public string? DocumentName { get; set; }
    public string? DocumentMimeType { get; set; }
    public long? DocumentSize { get; set; }
    public string? DocumentBlobPath { get; set; }
}

public class DiagramNode : IOrderedRecord
{
    public int? SortIndex { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public DiagramDeviceType DeviceType { get; set; }
    public string Label { get; set; } = "";
    public string? Ip { get; set; }
    public Guid? AssetId { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public string? Color { get; set; }
}

public class DiagramEdge
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid SourceNodeId { get; set; }
    public Guid TargetNodeId { get; set; }
    public string? Label { get; set; }
    public DiagramConnectionType ConnectionType { get; set; }
}
