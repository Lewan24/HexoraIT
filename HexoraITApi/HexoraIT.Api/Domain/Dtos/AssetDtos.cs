using System.ComponentModel.DataAnnotations;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Domain.Validation;

namespace HexoraITApi.Domain.Dtos;

public record AssetDto(Guid Id, string Name, AssetType Type, AssetStatus Status, string Location,
    string Owner, string Ip, DateTime UpdatedAt, bool Starred, List<string> Tags, string Notes, string? Serial, int? SortIndex = null,
    string TechnicalOwner = "", AssetCriticality Criticality = AssetCriticality.Unspecified, Guid? LocationId = null, string? OriginalLocation = null, List<InventoryField>? Specifications = null, [Range(1, 100)] int? RackUnits = null,
    bool ManagedSwitch = false, int HardwareVersion = 0, List<DevicePort>? Ports = null, List<RackPanel>? Panels = null, int? PortsPerRow = null, List<Guid>? PhotoIds = null, int? PortsPerSection = null, string? RackSet = null, int? RackPosition = null);

public record NetworkCable(Guid SourceId, Guid? PanelId, int SourcePort, Guid SwitchId, int SwitchPort, int Color, Guid? Id = null, Guid? OrganizerId = null);
public record CableRoute(NetworkCable Cable, Guid? RackId, Guid? OrganizerId);
public record AssetHierarchyLink(Guid SourceId, Guid TargetId, string Kind);
public record WiringDto(List<AssetRelationDto> Mounts, List<NetworkCable> Cables);
public record DisconnectPortsInput(Guid? PanelId, Guid? MountId, int RackVersion, int? SwitchVersion, int CableCount);
public record MountPosition(int FirstUnit, int Height, Guid? DestinationRackId = null, bool Panel = false);
public record HardwareInput(int Version, bool ManagedSwitch, List<DevicePort>? Ports, List<RackPanel>? Panels, bool ConfirmLoss = false, int? PortsPerRow = null, int? PortsPerSection = null);

public record CreateAssetDto(
    [Required, StringLength(200)] string Name, AssetType Type, AssetStatus Status,
    [StringLength(500)] string Location, [StringLength(200)] string Owner, [StringLength(45)] string Ip,
    [Required, StringCollection(100, 100)] List<string> Tags,
    [StringLength(100000)] string Notes, [StringLength(200)] string? Serial,
    [StringLength(200)] string? TechnicalOwner = null, AssetCriticality? Criticality = null, Guid? LocationId = null, List<InventoryField>? Specifications = null, [Range(1, 100)] int? RackUnits = null, bool ManagedSwitch = false, List<DevicePort>? Ports = null, [Range(1, 256)] int? PortsPerRow = null, [Range(1, 256)] int? PortsPerSection = null,
    [StringLength(80)] string? RackSet = null, [Range(1, 999)] int? RackPosition = null);

public record UpdateAssetDto(
    [Required, StringLength(200)] string Name, AssetType Type, AssetStatus Status,
    [StringLength(500)] string Location, [StringLength(200)] string Owner, [StringLength(45)] string Ip,
    [Required, StringCollection(100, 100)] List<string> Tags,
    [StringLength(100000)] string Notes, [StringLength(200)] string? Serial,
    [StringLength(200)] string? TechnicalOwner = null, AssetCriticality? Criticality = null, Guid? LocationId = null, List<InventoryField>? Specifications = null, [Range(1, 100)] int? RackUnits = null,
    [StringLength(80)] string? RackSet = null, [Range(1, 999)] int? RackPosition = null);

public record AssetLocationDto(Guid Id, Guid? ParentId, string Name, string Path);
public record CreateAssetLocationDto([Required, StringLength(96)] string Name, Guid? ParentId);
public record RenameLocationDto([Required, StringLength(96)] string Name);
public record MoveAssetsDto([Required, MinLength(1), MaxLength(200)] Guid[] AssetIds, Guid? LocationId);

public record AssetRelationDto(Guid Id, Guid SourceId, Guid TargetId, string Kind, int? FirstUnit = null, int? Height = null, string? Face = null, List<PatchCord>? PatchCords = null);
public record CreateAssetRelationDto(Guid TargetId, [Required, StringLength(32)] string Kind, int? FirstUnit = null, int? Height = null, string? Face = null);

public record AssetFieldChange(string Field, string? OldValue, string? NewValue);
public record AssetHistoryItem(Guid Id, DateTime OccurredAt, string? ActorName, string Action,
    string[] ChangedFields, AssetFieldChange[] Changes, string? OperationNumber, string? OperationStatus);
public record AssetHistoryPage(int Page, bool HasMore, DateTime ActivitySince, List<AssetHistoryItem> Items);
