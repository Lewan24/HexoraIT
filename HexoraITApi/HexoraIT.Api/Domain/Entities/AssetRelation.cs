namespace HexoraITApi.Domain.Entities;

public sealed record PatchCord(Guid PanelId, int PanelPort, int SwitchPort, int Color,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] Guid? OrganizerId = null)
{
    public bool Fits(Asset rack, Asset device) =>
        device.Type == AssetType.Switch && SwitchPort > 0 && SwitchPort <= device.Ports.Count &&
        Color is >= 0 and < 8 && PanelPort > 0 && rack.Panels.Any(p => p.Id == PanelId && PanelPort <= p.Ports.Count);
}

public sealed class AssetRelation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid SourceId { get; set; }
    public Guid TargetId { get; set; }
    public string Kind { get; set; } = "";

    public List<PatchCord> PatchCords { get; set; } = [];
    public int? FirstUnit { get; set; }
    public int? Height { get; set; }
    public string? Face { get; set; }

    public static bool Fits(int? capacity, int? first, int? height, string? face) =>
        capacity is >= 1 and <= 100 && first is >= 1 and <= 100 && height is >= 1 and <= 100 &&
        first + height - 1 <= capacity && face is "front" or "rear" or "both";

    public static bool IsValid(Guid source, Guid target, string kind) =>
        source != target && kind is "runsOn" or "dependsOn" or "connectsThrough" or "rackMount";
}
