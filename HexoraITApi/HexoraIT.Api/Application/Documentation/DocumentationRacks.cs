using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.Documentation;

public sealed partial class DocumentationService
{
    // Only the layout of mounted devices is included when exporting a rack on its own.
    // Notes, inventory values and other device details belong to the selected records.
    private async Task<Dictionary<Guid, DocumentationRack>> RackSnapshotsAsync(Guid org, List<Asset> devices,
        List<AssetRelation> relations, CancellationToken token)
    {
        var racks = devices.Where(d => d.Type == AssetType.Rack && d.RackUnits is > 0 and <= 100)
            .ToDictionary(d => d.Id, d => new DocumentationRack(d.RackUnits!.Value, d.RackSet, d.RackPosition, [], []));
        if (racks.Count == 0) return racks;
        var mounts = relations.Where(m => m.Kind == "rackMount" && racks.ContainsKey(m.SourceId)).ToList();
        var ids = mounts.Select(m => m.TargetId).Concat(racks.Keys).Distinct().ToArray();
        var direct = await db.AssetCables.AsNoTracking().Where(c => c.OrganizationId == org && c.PortColor != null &&
            (ids.Contains(c.SourceId) || ids.Contains(c.TargetId))).ToListAsync(token);
        var all = ids.Concat(direct.SelectMany(c => new[] { c.SourceId, c.TargetId })).Distinct().ToArray();
        var assets = devices.ToDictionary(a => a.Id);
        var extra = all.Except(assets.Keys).ToArray();
        foreach (var asset in await db.Assets.AsNoTracking().Where(a => a.OrganizationId == org && extra.Contains(a.Id)).ToListAsync(token))
            assets.Add(asset.Id, asset);
        var parents = await db.AssetRelations.AsNoTracking().Where(m => m.OrganizationId == org && m.Kind == "rackMount" && all.Contains(m.TargetId))
            .ToDictionaryAsync(m => m.TargetId, m => m.SourceId, token);
        var parentIds = parents.Values.Distinct().ToArray();
        var names = await db.Assets.AsNoTracking().Where(a => a.OrganizationId == org && parentIds.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, a => a.Name, token);
        foreach (var (id, rack) in racks)
            foreach (var p in assets[id].Panels)
                rack.Faces.Add(new(id, p.Id, p.Name, "PatchPanel", null, p.FirstUnit, p.Height, p.Ports.Count, p.PortsPerRow, p.PortsPerSection, p.Organizer));
        foreach (var m in mounts)
            if (assets.TryGetValue(m.TargetId, out var a) && m.FirstUnit is int first && m.Height is int height)
                racks[m.SourceId].Faces.Add(new(a.Id, null, a.Name, a.Type.ToString(), a.Ip, first, height, a.Ports.Count, a.PortsPerRow, a.PortsPerSection));

        var guides = racks.Values.SelectMany(r => r.Faces).Where(f => f.Organizer).ToLookup(f => f.Panel);
        Guid Owner(RackJack jack) => jack.Panel.HasValue ? jack.Device : parents.GetValueOrDefault(jack.Device);
        string Label(RackJack jack)
        {
            var a = assets[jack.Device];
            var panel = a.Panels.Find(p => p.Id == jack.Panel);
            var parent = names.GetValueOrDefault(Owner(jack));
            var name = panel != null ? $"{a.Name} / {panel.Name}" : parent == null ? a.Name : $"{parent} / {a.Name}";
            return $"{name} · {jack.Port}";
        }
        void Connect(RackJack from, RackJack to, int color, Guid? guide)
        {
            if (!assets.ContainsKey(from.Device) || !assets.ContainsKey(to.Device) || color is < 0 or > 7) return;
            var via = guide.HasValue ? guides[guide].FirstOrDefault() : null;
            var wire = new RackWire(from, to, color, guide, Label(from), Label(to),
                via == null ? null : $"{assets[via.Device].Name} / U{via.First} · {via.Name}");
            if (racks.TryGetValue(Owner(from), out var left)) left.Wires.Add(wire);
            if (racks.TryGetValue(Owner(to), out var right) && right != left) right.Wires.Add(wire);
        }
        foreach (var m in mounts)
            foreach (var c in m.PatchCords)
                Connect(new(m.SourceId, c.PanelId, c.PanelPort), new(m.TargetId, null, c.SwitchPort), c.Color, c.OrganizerId);
        foreach (var c in direct)
        {
            var (panel, port) = c.Endpoint(c.SourceId);
            Connect(new(c.SourceId, panel, port), new(c.TargetId, null, c.Endpoint(c.TargetId).Number), c.PortColor!.Value, c.OrganizerId);
        }
        foreach (var rack in racks.Values)
            rack.Wires.Sort((a,b) =>
            {
                var byDevice = a.To.Device.CompareTo(b.To.Device);
                return byDevice != 0 ? byDevice : a.To.Port.CompareTo(b.To.Port);
            });
        return racks;
    }
}
