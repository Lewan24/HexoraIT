using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed partial class AssetService
{
    private async Task<bool> PositionOccupiedAsync(Asset rack, int first, int height, Guid? except, CancellationToken token, Guid? exceptPanel = null) =>
        rack.Panels.Any(p => p.Id != exceptPanel && p.FirstUnit < first + height && first < p.FirstUnit + p.Height) ||
        await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.SourceId == rack.Id && r.Kind == "rackMount" &&
            r.Id != except && r.FirstUnit < first + height && first < r.FirstUnit + r.Height, token);

    public async Task<ApiOperationResult> MoveMountAsync(Guid id, Guid mountId, MountPosition position, CancellationToken token)
    {
        var destination = position.DestinationRackId ?? id;
        var ids = new[] { id, destination }.Distinct().Order().ToArray();
        if (await db.Assets.CountAsync(a => ids.Contains(a.Id) && a.Type == AssetType.Rack, token) != ids.Length)
            return new(404);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        foreach (var key in ids) await LockAssetAsync(key, token);
        var racks = await db.Assets.Where(a => ids.Contains(a.Id) && a.Type == AssetType.Rack).ToDictionaryAsync(a => a.Id, token);
        if (racks.Count != ids.Length || racks[id].OrganizationId != racks[destination].OrganizationId) return new(404);
        var source = racks[id];
        var target = racks[destination];
        foreach (var key in ids)
            if (!await userContext.HasPermissionAsync(source.OrganizationId, "assets", true, key)) return new(403);
        if (source != target && (string.IsNullOrWhiteSpace(source.RackSet) || source.RackSet != target.RackSet)) return new(400);
        var panel = position.Panel ? source.Panels.SingleOrDefault(p => p.Id == mountId) : null;
        var mount = position.Panel ? null : await db.AssetRelations.FirstOrDefaultAsync(r =>
            r.Id == mountId && r.SourceId == id && r.Kind == "rackMount", token);
        if (panel == null && mount == null) return new(404);
        if (!AssetRelation.Fits(target.RackUnits, position.FirstUnit, position.Height, "both")) return new(400);
        if (await PositionOccupiedAsync(target, position.FirstUnit, position.Height, mount?.Id, token,
            source == target ? panel?.Id : null)) return new(409);
        if (panel != null && panel.Height != position.Height) return new(409);
        if (source != target)
        {
            if (panel != null && (target.Panels.Count >= 100 || target.Panels.Any(p => p.Id == mountId))) return new(409);
            if (mount != null && mount.Height != position.Height) return new(409);
            if (!await TransferCordsAsync(source, target, mount, panel, token)) return new(409);
        }
        if (panel != null)
        {
            source.Panels = source.Panels.Where(p => p.Id != mountId).ToList();
            target.Panels = [..target.Panels, panel with { FirstUnit = position.FirstUnit }];
        }
        else
        {
            mount!.SourceId = destination;
            mount.FirstUnit = position.FirstUnit;
            mount.Height = position.Height;
            mount.Face = "both";
        }
        if (panel != null || source != target)
            foreach (var rack in racks.Values)
            {
                rack.HardwareVersion++;
                rack.UpdatedAt = DateTime.UtcNow;
            }
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        await tx.CommitAsync(token);
        return new(204);
    }

    // Local panel cords live on the mount. Once separated, keep the same jacks as independent cables.
    private async Task<bool> TransferCordsAsync(Asset source, Asset target, AssetRelation? mount, RackPanel? panel, CancellationToken token)
    {
        var local = mount != null ? new List<AssetRelation> { mount } : await db.AssetRelations.IgnoreQueryFilters()
            .Where(m => m.SourceId == source.Id && m.Kind == "rackMount").ToListAsync(token);
        var direct = panel == null ? new List<AssetCable>() : (await NetworkCables(source.Id).ToListAsync(token))
            .Where(c => c.SourceId == source.Id && c.Endpoint(source.Id).Panel == panel.Id).ToList();
        var peers = direct.Select(c => c.TargetId).ToHashSet();
        foreach (var row in local)
        {
            var cords = row.PatchCords.Where(c => panel == null || c.PanelId == panel.Id).ToList();
            if (cords.Count == 0) continue;
            peers.Add(row.TargetId);
            foreach (var cord in cords)
                db.AssetCables.Add(CreateWire(source.OrganizationId, new NetworkCable(panel == null ? source.Id : target.Id,
                    cord.PanelId, cord.PanelPort, row.TargetId, cord.SwitchPort, cord.Color, OrganizerId: cord.OrganizerId)));
            row.PatchCords = row.PatchCords.Except(cords).ToList();
        }
        if (peers.Count > 0 && (!(await userContext.GetWritableResourceIdsAsync(source.OrganizationId, "assets", peers, token)).SetEquals(peers) ||
            await db.Assets.CountAsync(a => a.OrganizationId == source.OrganizationId && peers.Contains(a.Id), token) != peers.Count))
            return false;
        foreach (var wire in direct) wire.SourceId = target.Id;
        return true;
    }

    // Replace nested lists so EF's snapshots see the changes. Keep descriptions untouched.
    private static void SyncPorts(Asset rack, Asset device, List<PatchCord> cords, bool connected)
    {
        var switchPorts = device.Ports.ToList();
        foreach (var cord in cords)
        {
            var n = cord.SwitchPort - 1;
            switchPorts[n] = switchPorts[n] with { Connected = connected };
        }
        device.Ports = switchPorts;
        var panels = rack.Panels.ToList();
        foreach (var group in cords.GroupBy(c => c.PanelId))
        {
            var index = panels.FindIndex(p => p.Id == group.Key);
            var ports = panels[index].Ports.ToList();
            foreach (var cord in group)
            {
                var n = cord.PanelPort - 1;
                ports[n] = ports[n] with { Connected = connected };
            }
            panels[index] = panels[index] with { Ports = ports };
        }
        rack.Panels = panels;
        rack.HardwareVersion++;
        device.HardwareVersion++;
        rack.UpdatedAt = device.UpdatedAt = DateTime.UtcNow;
    }

    public async Task<ApiOperationResult> PatchCordAsync(Guid id, Guid mountId, PatchCord cord, bool disconnect, CancellationToken token)
    {
        var target = await db.AssetRelations.Where(r => r.Id == mountId && r.SourceId == id && r.Kind == "rackMount")
            .Select(r => new { r.TargetId, r.OrganizationId }).SingleOrDefaultAsync(token);
        if (target == null) return new(404);
        if (!await userContext.HasPermissionAsync(target.OrganizationId, "assets", true, id)) return new(403);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        foreach (var endpoint in new[] { id, target.TargetId }.Order()) await LockAssetAsync(endpoint, token);
        var mount = await db.AssetRelations.SingleOrDefaultAsync(r => r.Id == mountId && r.SourceId == id &&
            r.Kind == "rackMount" && r.TargetId == target.TargetId, token);
        var rack = await db.Assets.SingleOrDefaultAsync(a => a.Id == id && a.Type == AssetType.Rack, token);
        var device = await db.Assets.SingleOrDefaultAsync(a => a.Id == target.TargetId, token);
        if (mount == null || rack == null || device == null) return new(404);
        if (!disconnect && cord.OrganizerId.HasValue || !cord.Fits(rack, device)) return new(400);
        if (disconnect)
        {
            if (mount.PatchCords.RemoveAll(p => (p with { OrganizerId = null }) == (cord with { OrganizerId = null })) == 0) return new(409);
        }
        else
        {
            if (await TakenAsync(id, AssetCable.Jack(cord.PanelPort, cord.PanelId), token) ||
                await TakenAsync(device.Id, AssetCable.Jack(cord.SwitchPort), token)) return new(409);
            // Hidden mounts still reserve their panel ports.
            var occupied = await db.AssetRelations.IgnoreQueryFilters()
                .Where(r => r.SourceId == id && r.Kind == "rackMount").Select(r => r.PatchCords).ToListAsync(token);
            if (mount.PatchCords.Any(c => c.SwitchPort == cord.SwitchPort) ||
                occupied.SelectMany(list => list).Any(c => c.PanelId == cord.PanelId && c.PanelPort == cord.PanelPort)) return new(409);
            mount.PatchCords.Add(cord);
        }
        SyncPorts(rack, device, [cord], !disconnect);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        await tx.CommitAsync(token);
        return new(204);
    }

    public async Task<ApiOperationResult> DisconnectPortsAsync(Guid id, DisconnectPortsInput input, CancellationToken token)
    {
        if (input.PanelId.HasValue == input.MountId.HasValue || input.CableCount is < 0 or > 256) return new(400);
        var org = await db.Assets.Where(a => a.Id == id && a.Type == AssetType.Rack)
            .Select(a => (Guid?)a.OrganizationId).SingleOrDefaultAsync(token);
        if (org == null) return new(404);
        if (!await userContext.HasPermissionAsync(org.Value, "assets", true, id)) return new(403);

        await using var tx = await db.Database.BeginTransactionAsync(token);
        var mounts = await db.AssetRelations.Where(r => r.SourceId == id && r.Kind == "rackMount" &&
            (input.MountId == null || r.Id == input.MountId)).ToListAsync(token);
        if (input.MountId.HasValue && mounts.Count == 0) return new(404);
        if (input.PanelId.HasValue) mounts.RemoveAll(m => !m.PatchCords.Any(c => c.PanelId == input.PanelId));
        var selectedId = input.PanelId.HasValue ? id : mounts.Single().TargetId;
        var direct = await NetworkCables(selectedId).ToListAsync(token);
        direct.RemoveAll(c => c.Endpoint(selectedId).Panel != input.PanelId);
        var ids = mounts.Select(m => m.TargetId).Append(id)
            .Concat(direct.SelectMany(c => new[] { c.SourceId, c.TargetId })).Distinct().Order().ToArray();
        foreach (var endpoint in ids) await LockAssetAsync(endpoint, token);
        var assets = await db.Assets.Where(a => ids.Contains(a.Id) && a.OrganizationId == org.Value)
            .ToDictionaryAsync(a => a.Id, token);
        if (assets.Count != ids.Length || assets[id].Type != AssetType.Rack) return new(404);
        var rack = assets[id];
        if (rack.HardwareVersion != input.RackVersion) return new(409);
        if (input.MountId.HasValue && !await db.AssetRelations.AnyAsync(m => m.Id == input.MountId &&
            m.SourceId == id && m.TargetId == selectedId && m.Kind == "rackMount", token)) return new(409);
        bool Selected(PatchCord c) => input.PanelId == null || c.PanelId == input.PanelId;
        if (direct.Count + mounts.Sum(m => m.PatchCords.Count(Selected)) != input.CableCount) return new(409);

        if (input.PanelId is Guid panelId)
        {
            if (!rack.Panels.Any(p => p.Id == panelId)) return new(404);
            // Never clear a panel port belonging to an inaccessible mount.
            var all = await db.AssetRelations.IgnoreQueryFilters().Where(r => r.SourceId == id && r.Kind == "rackMount")
                .Select(r => r.PatchCords).ToListAsync(token);
            if (direct.Count + all.Sum(list => list.Count(Selected)) != input.CableCount) return new(409);
        }
        else
        {
            var device = assets[mounts.Single().TargetId];
            if (device.Type == AssetType.Rack) return new(400);
            if (!await userContext.HasPermissionAsync(org.Value, "assets", true, device.Id)) return new(403);
            if (device.HardwareVersion != input.SwitchVersion) return new(409);
        }

        foreach (var endpoint in direct.SelectMany(c => new[] { c.SourceId, c.TargetId }).Distinct())
            if (!await userContext.HasPermissionAsync(org.Value, "assets", true, endpoint)) return new(403);
        foreach (var cable in direct)
        {
            var peer = cable.SourceId == selectedId ? cable.TargetId : cable.SourceId;
            SetJack(assets[peer], cable, false);
            db.AssetCables.Remove(cable);
        }
        foreach (var mount in mounts)
        {
            var device = assets[mount.TargetId];
            var cords = mount.PatchCords.Where(Selected).ToList();
            if (cords.Any(c => !c.Fits(rack, device))) return new(409);
            SyncPorts(rack, device, cords, false);
            mount.PatchCords.RemoveAll(Selected);
            if (input.MountId.HasValue)
                device.Ports = device.Ports.Select(p => p with { Connected = false }).ToList();
        }
        if (input.PanelId.HasValue)
        {
            rack.Panels = rack.Panels.Select(p => p.Id != input.PanelId ? p : p with
            {
                Ports = p.Ports.Select(port => port with { Connected = false }).ToList()
            }).ToList();
        }
        rack.HardwareVersion = input.RackVersion + 1;
        rack.UpdatedAt = DateTime.UtcNow;
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        await tx.CommitAsync(token);
        return new(204);
    }

    public async Task<ApiOperationResult> HardwareAsync(Guid id, HardwareInput input, CancellationToken token)
    {
        var device = await db.Assets.FirstOrDefaultAsync(a => a.Id == id, token);
        if (device == null) return new(404);
        if (!await userContext.HasPermissionAsync(device.OrganizationId, "assets", true, id)) return new(403);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        await LockAssetAsync(id, token);
        await db.Entry(device).ReloadAsync(token);
        if (input.Version != device.HardwareVersion) return new(409);
        if (input.PortsPerSection is < 1 or > 256 || input.PortsPerRow is < 1 or > 256 || device.Type != AssetType.Switch && input.ManagedSwitch || !DevicePort.Valid(input.Ports) ||
            !RackPanel.Valid(input.Panels, device.RackUnits)) return new(400);
        var ports = input.Ports!;
        // A replacement organizer must never inherit routes of a removed one.
        var panels = input.Panels!.Select(p => p.Organizer && !device.Panels.Any(old => old.Organizer && old.Id == p.Id)
            ? p with { Id = Guid.NewGuid() } : p).ToList();
        if (device.Type != AssetType.Rack && panels.Count > 0 ||
            device.Type == AssetType.Rack && (ports.Count > 0 || input.ManagedSwitch)) return new(400);
        if (!input.ConfirmLoss && (ports.Count < device.Ports.Count ||
            device.Panels.Any(old => !panels.Any(p => p.Id == old.Id && p.Ports.Count >= old.Ports.Count)))) return new(409);
        var cords = await db.AssetRelations.IgnoreQueryFilters().Where(r => r.Kind == "rackMount" &&
            (r.SourceId == id || r.TargetId == id)).Select(r => r.PatchCords).ToListAsync(token);
        if (cords.SelectMany(list => list).Any(c => device.Type == AssetType.Switch
            ? c.SwitchPort > ports.Count : !panels.Any(p => p.Id == c.PanelId && p.Ports.Count >= c.PanelPort)))
            return new(409, "Disconnect patch cords first.");
        if (panels.Count > 0)
        {
            var mounts = await db.AssetRelations.IgnoreQueryFilters().Where(r => r.SourceId == id && r.Kind == "rackMount")
                .Select(r => new { r.FirstUnit, r.Height }).ToListAsync(token);
            if (panels.Any(p => mounts.Any(r => r.FirstUnit < p.FirstUnit + p.Height && p.FirstUnit < r.FirstUnit + r.Height)))
                return new(409);
        }
        foreach (var cable in await NetworkCables(id).ToListAsync(token))
        {
            var (panel, number) = cable.Endpoint(id);
            var wired = panel.HasValue ? panels.FirstOrDefault(p => p.Id == panel)?.Ports : ports;
            if (wired == null || number < 1 || number > wired.Count) return new(409);
            wired[number - 1] = wired[number - 1] with { Connected = true };
        }
        foreach (var cord in cords.SelectMany(list => list))
        {
            var wired = device.Type == AssetType.Switch ? ports : panels.First(p => p.Id == cord.PanelId).Ports;
            var index = (device.Type == AssetType.Switch ? cord.SwitchPort : cord.PanelPort) - 1;
            wired[index] = wired[index] with { Connected = true };
        }
        if (device.Type != AssetType.Rack)
        {
            device.PortsPerRow = input.PortsPerRow ?? device.PortsPerRow;
            device.PortsPerSection = input.PortsPerSection;
        }
        device.ManagedSwitch = input.ManagedSwitch;
        device.Ports = ports;
        device.Panels = panels;
        device.HardwareVersion++;
        device.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(token);
        await tx.CommitAsync(token);
        return new(204);
    }
}
