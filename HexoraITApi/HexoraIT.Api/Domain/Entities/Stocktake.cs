namespace HexoraITApi.Domain.Entities;

public sealed class Stocktake
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid UserId { get; set; }
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ClosedAt { get; set; }
    public int Version { get; set; } = 1;
    public List<StocktakeRow> Rows { get; set; } = [];
}

public record StocktakeRow(Guid AssetId, string Name, Guid? LocationId, string Location, bool Expected,
    DateTime? SeenAt = null, Guid? FoundId = null, string? Found = null);
