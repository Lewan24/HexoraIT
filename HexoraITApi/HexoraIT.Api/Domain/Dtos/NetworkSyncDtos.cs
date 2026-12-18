namespace HexoraITApi.Domain.Dtos;

public record NetworkSyncIssueDto(Guid? AssetId, string Name, string Ip, string Reason);
public record NetworkSyncRequestDto(HashSet<string>? Confirmations);
public record NetworkReservationDto(Guid EntryId, Guid SubnetId, string SubnetName, string Cidr, string Ip,
    string Label, string? PlainText, string Notes, Guid? AssignedAssetId,
    Guid AssetId, string AssetName, string AssetType, string Location, string? Serial, string? PreviousIp,
    string Confirmation);
public record NetworkSyncResultDto(int Added, int Updated, int Unchanged, int Skipped, int IssueCount, List<NetworkSyncIssueDto> Issues, List<NetworkReservationDto> Reservations);
