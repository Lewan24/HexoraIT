using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed partial class AssetService
{
    // Unfiltered queries are only used to reserve ports, never to return hidden endpoints.
    private IQueryable<AssetCable> NetworkCables(Guid id) => db.AssetCables.IgnoreQueryFilters()
        .Where(c => c.PortColor != null && (c.SourceId == id || c.TargetId == id));

    public async Task<ApiOperationResult> WiringAsync(Guid id, CancellationToken token)
    {
        var org = await db.Assets.Where(a => a.Id == id).Select(a => (Guid?)a.OrganizationId).SingleOrDefaultAsync(token);
        if (org == null) return new(404);
        var mounts = await db.AssetRelations.Where(r => r.OrganizationId == org && r.Kind == "rackMount")
            .Select(r => new AssetRelationDto(r.Id, r.SourceId, r.TargetId, r.Kind, r.FirstUnit, r.Height, r.Face, r.PatchCords))
            .ToListAsync(token);
        var rows = await db.AssetCables.AsNoTracking().Where(c => c.OrganizationId == org && c.PortColor != null).ToListAsync(token);
        var cables = rows.Select(c => new NetworkCable(c.SourceId, c.Endpoint(c.SourceId).Panel,
            c.Endpoint(c.SourceId).Number, c.TargetId, c.Endpoint(c.TargetId).Number, c.PortColor!.Value, c.Id, c.OrganizerId)).ToList();
        return new(200, new WiringDto(mounts, cables));
    }

    private static void SetJack(Asset asset, AssetCable cable, bool connected)
    {
        var (panel, number) = cable.Endpoint(asset.Id);
        var ports = (panel.HasValue ? asset.Panels.Single(p => p.Id == panel).Ports : asset.Ports).ToList();
        ports[number - 1] = ports[number - 1] with { Connected = connected };
        if (panel.HasValue)
            asset.Panels = asset.Panels.Select(p => p.Id == panel ? p with { Ports = ports } : p).ToList();
        else asset.Ports = ports;
        asset.HardwareVersion++;
        asset.UpdatedAt = DateTime.UtcNow;
    }

    private async Task<bool> TakenAsync(Guid assetId, string jack, CancellationToken token) =>
        await NetworkCables(assetId).AnyAsync(c => c.SourceId == assetId && c.SourcePort == jack ||
            c.TargetId == assetId && c.TargetPort == jack, token);

    private static AssetCable CreateWire(Guid org, NetworkCable input)
    {
        var wire = new AssetCable
        {
            OrganizationId = org, SourceId = input.SourceId, TargetId = input.SwitchId,
            SourcePort = AssetCable.Jack(input.SourcePort, input.PanelId), TargetPort = AssetCable.Jack(input.SwitchPort),
            Medium = "copper", PortColor = input.Color, OrganizerId = input.OrganizerId
        };
        wire.Label = $"RJ45-{wire.Id:N}";
        return wire;
    }

    public async Task<ApiOperationResult> RouteCableAsync(Guid id, CableRoute input, CancellationToken token)
    {
        var c = input.Cable;
        if (c == null || c.SwitchId != id || c.SourceId == id || input.RackId.HasValue != input.OrganizerId.HasValue ||
            c.Id == null && c.PanelId == null) return new(400);
        var ids = new HashSet<Guid> { id, c.SourceId };
        if (input.RackId is Guid rackId) ids.Add(rackId);
        if (await db.Assets.CountAsync(a => ids.Contains(a.Id), token) != ids.Count) return new(404);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        foreach (var key in ids.Order()) await LockAssetAsync(key, token);
        var assets = await db.Assets.Where(a => ids.Contains(a.Id)).ToDictionaryAsync(a => a.Id, token);
        if (assets.Count != ids.Count || assets.Values.Any(a => a.OrganizationId != assets[id].OrganizationId)) return new(404);
        var org = assets[id].OrganizationId;
        foreach (var key in ids)
            if ((key != id || c.Id.HasValue) && !await userContext.HasPermissionAsync(org, "assets", true, key)) return new(403);
        if (input.RackId is Guid owner)
        {
            var rack = assets[owner];
            if (rack.Type != AssetType.Rack || !rack.Panels.Any(p => p.Organizer && p.Id == input.OrganizerId)) return new(409);
            var locations = await db.AssetRelations.Where(m => m.Kind == "rackMount" && (m.TargetId == id || m.TargetId == c.SourceId))
                .Select(m => m.SourceId).ToListAsync(token);
            if (c.PanelId.HasValue) locations.Add(c.SourceId);
            if (!locations.Contains(owner) && (string.IsNullOrWhiteSpace(rack.RackSet) ||
                !await db.Assets.AnyAsync(a => locations.Contains(a.Id) && a.OrganizationId == org && a.RackSet == rack.RackSet, token))) return new(400);
        }
        if (c.Id is Guid cableId)
        {
            var wire = await db.AssetCables.SingleOrDefaultAsync(w => w.Id == cableId && w.SourceId == c.SourceId &&
                w.TargetId == id && w.PortColor == c.Color, token);
            if (wire == null || wire.OrganizerId != c.OrganizerId || wire.Endpoint(c.SourceId) != (c.PanelId, c.SourcePort) ||
                wire.Endpoint(id).Number != c.SwitchPort) return new(409);
            wire.OrganizerId = input.OrganizerId;
        }
        else
        {
            var mount = await db.AssetRelations.SingleOrDefaultAsync(m => m.SourceId == c.SourceId && m.TargetId == id && m.Kind == "rackMount", token);
            var cord = new PatchCord(c.PanelId!.Value, c.SourcePort, c.SwitchPort, c.Color, c.OrganizerId);
            if (mount == null || !mount.PatchCords.Contains(cord)) return new(409);
            mount.PatchCords = mount.PatchCords.Select(p => p == cord ? p with { OrganizerId = input.OrganizerId } : p).ToList();
        }
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        await tx.CommitAsync(token);
        return new(204);
    }

    public async Task<ApiOperationResult> WireAsync(Guid id, NetworkCable input, CancellationToken token)
    {
        if (input.Id == null && input.OrganizerId != null || id != input.SwitchId || id == input.SourceId || input.Color is < 0 or > 7 ||
            input.SourcePort is < 1 or > 256 || input.SwitchPort is < 1 or > 256) return new(400);
        var ids = new[] { id, input.SourceId };
        if (await db.Assets.CountAsync(a => ids.Contains(a.Id), token) != 2) return new(404);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        foreach (var endpoint in ids.Order()) await LockAssetAsync(endpoint, token);
        var assets = await db.Assets.Where(a => ids.Contains(a.Id)).ToDictionaryAsync(a => a.Id, token);
        if (assets.Count != 2 || assets[id].OrganizationId != assets[input.SourceId].OrganizationId) return new(404);
        var org = assets[id].OrganizationId;
        foreach (var endpoint in ids)
            if (!await userContext.HasPermissionAsync(org, "assets", true, endpoint)) return new(403);
        var wire = CreateWire(org, input);
        if (!wire.Fits(assets[input.SourceId], assets[id])) return new(400);
        if (input.Id is Guid cableId)
        {
            var stored = await db.AssetCables.SingleOrDefaultAsync(c => c.Id == cableId && c.PortColor == input.Color &&
                c.SourceId == input.SourceId && c.TargetId == id && c.SourcePort == wire.SourcePort &&
                c.TargetPort == wire.TargetPort, token);
            if (stored == null) return new(404);
            db.AssetCables.Remove(stored);
        }
        else
        {
            if (await TakenAsync(input.SourceId, wire.SourcePort, token) || await TakenAsync(id, wire.TargetPort, token))
                return new(409);
            var mounts = await db.AssetRelations.IgnoreQueryFilters().Where(r => r.Kind == "rackMount" &&
                (ids.Contains(r.TargetId) || r.SourceId == input.SourceId))
                .Select(r => new { r.SourceId, r.TargetId, r.PatchCords }).ToListAsync(token);
            if (mounts.Any(m => m.PatchCords.Any(c => m.TargetId == id && c.SwitchPort == input.SwitchPort ||
                m.TargetId == input.SourceId && c.SwitchPort == input.SourcePort ||
                m.SourceId == input.SourceId && c.PanelId == input.PanelId && c.PanelPort == input.SourcePort))) return new(409);
            db.AssetCables.Add(wire);
        }
        foreach (var asset in assets.Values) SetJack(asset, wire, input.Id == null);
        await db.SaveChangesAsync(token);
        await tx.CommitAsync(token);
        return new(204);
    }
}
