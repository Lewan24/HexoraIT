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
    public Guid? OrganizerId { get; set; }
    public int? PortColor { get; set; }
    public static string Jack(int number, Guid? panel = null) =>
        panel.HasValue ? $"PP:{panel:D}:{number}" : $"RJ45:{number}";

    public (Guid? Panel, int Number) Endpoint(Guid id)
    {
        var key = SourceId == id ? SourcePort : TargetPort;
        var parts = key.Split(':');
        Guid? panel = parts.Length == 3 && Guid.TryParse(parts[1], out var parsed) ? parsed : null;
        return int.TryParse(parts[^1], out var n) && n > 0 && key == Jack(n, panel) ? (panel, n) : (null, 0);
    }

    public bool Fits(Asset source, Asset target)
    {
        var (panel, port) = Endpoint(source.Id);
        var (otherPanel, other) = Endpoint(target.Id);
        return PortColor is >= 0 and < 8 && Medium == "copper" && source.Id != target.Id &&
            target.Type == AssetType.Switch && otherPanel == null && other > 0 && other <= target.Ports.Count &&
            port > 0 && (panel == null ? source.Type != AssetType.Rack && port <= source.Ports.Count :
                source.Type == AssetType.Rack && source.Panels.Any(p => p.Id == panel && port <= p.Ports.Count));
    }

    public int? Vlan { get; set; }
    public Guid? ProjectId { get; set; }

    public bool Valid() => SourceId != TargetId && Label.Length is > 0 and <= 80 &&
        SourcePort.Length is > 0 and <= 80 && TargetPort.Length is > 0 and <= 80 &&
        Medium is "copper" or "fiber" or "power" && (Vlan == null || Medium != "power" && Vlan is >= 1 and <= 4094);
}
