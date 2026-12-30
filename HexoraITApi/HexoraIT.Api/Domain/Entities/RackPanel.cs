namespace HexoraITApi.Domain.Entities;

public sealed record DevicePort(string Description, bool Connected)
{
    public static bool Valid(List<DevicePort>? ports) =>
        ports is { Count: <= 256 } && ports.All(p => p?.Description is { Length: <= 250 });
}

public sealed record RackPanel(Guid Id, string Name, int FirstUnit, int Height, List<DevicePort> Ports, int? PortsPerRow = null, int? PortsPerSection = null, bool Organizer = false)
{
    public static bool Valid(List<RackPanel>? panels, int? capacity)
    {
        if (panels is not { Count: <= 100 }) return false;
        var ids = new HashSet<Guid>();
        var units = new HashSet<int>();
        foreach (var panel in panels)
        {
            if (panel == null || panel.Id == Guid.Empty || !ids.Add(panel.Id) || string.IsNullOrWhiteSpace(panel.Name) ||
                panel.PortsPerSection is < 1 or > 256 || panel.PortsPerRow is < 1 or > 256 || panel.Name.Length > 120 || !DevicePort.Valid(panel.Ports) ||
                (panel.Organizer ? panel.Height != 1 || panel.Ports.Count != 0 || panel.PortsPerRow != null || panel.PortsPerSection != null : panel.Ports.Count == 0) ||
                !AssetRelation.Fits(capacity, panel.FirstUnit, panel.Height, "both")) return false;
            for (int u = panel.FirstUnit; u < panel.FirstUnit + panel.Height; u++)
                if (!units.Add(u)) return false;
        }
        return true;
    }
}
