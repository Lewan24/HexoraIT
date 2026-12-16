namespace HexoraITApi.Domain.Entities;

public sealed class AssetRelation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid SourceId { get; set; }
    public Guid TargetId { get; set; }
    public string Kind { get; set; } = "";

    public int? FirstUnit { get; set; }
    public int? Height { get; set; }
    public string? Face { get; set; }

    public static bool Fits(int? capacity, int? first, int? height, string? face) =>
        capacity is >= 1 and <= 100 && first is >= 1 and <= 100 && height is >= 1 and <= 100 &&
        first + height - 1 <= capacity && face is "front" or "rear" or "both";

    public static bool IsValid(Guid source, Guid target, string kind) =>
        source != target && kind is "runsOn" or "dependsOn" or "connectsThrough" or "rackMount";
}
