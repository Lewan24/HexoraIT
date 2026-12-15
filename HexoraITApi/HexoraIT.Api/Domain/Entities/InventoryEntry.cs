namespace HexoraITApi.Domain.Entities;

public record InventoryField(string Label, string Value);
public record InventoryRevision(DateTime At, string Actor, string Number, string Name, DateOnly? ReceivedOn,
    decimal? UnitValue, int Quantity, List<InventoryField> Fields, List<Guid> AssetIds);

public sealed class InventoryEntry : BaseEntity, IAssetLinks
{
    public string Name { get; set; } = "";
    public string Number { get; set; } = "";
    public string NumberKey { get; set; } = "";
    public DateOnly? ReceivedOn { get; set; }
    public decimal? UnitValue { get; set; }
    public int Quantity { get; set; }
    public List<InventoryField> Fields { get; set; } = [];
    public List<Guid> AssetIds { get; set; } = [];
    public List<InventoryRevision> Revisions { get; set; } = [];
    public int Version { get; set; }
}
