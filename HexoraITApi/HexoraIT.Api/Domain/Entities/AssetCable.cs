namespace HexoraITApi.Domain.Entities;

public sealed class AssetCable
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid SourceId { get; set; }
    public Guid TargetId { get; set; }
    public string Label { get; set; } = "";
    public string SourcePort { get; set; } = "";
    public string TargetPort { get; set; } = "";
    public string Medium { get; set; } = "";
    public int? Vlan { get; set; }
    public Guid? ProjectId { get; set; }

    public bool Valid() => SourceId != TargetId && Label.Length is > 0 and <= 80 &&
        SourcePort.Length is > 0 and <= 80 && TargetPort.Length is > 0 and <= 80 &&
        Medium is "copper" or "fiber" or "power" && (Vlan == null || Medium != "power" && Vlan is >= 1 and <= 4094);
}
