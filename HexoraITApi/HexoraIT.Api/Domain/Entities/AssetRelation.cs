namespace HexoraITApi.Domain.Entities;

public sealed class AssetRelation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid SourceId { get; set; }
    public Guid TargetId { get; set; }
    public string Kind { get; set; } = "";

    public static bool IsValid(Guid source, Guid target, string kind) =>
        source != target && kind is "runsOn" or "dependsOn" or "connectsThrough";
}
