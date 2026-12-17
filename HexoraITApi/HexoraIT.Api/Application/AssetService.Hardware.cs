using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public sealed partial class AssetService
{
    private async Task<bool> PositionOccupiedAsync(Asset rack, int first, int height, Guid? except, CancellationToken token) =>
        rack.Panels.Any(p => p.FirstUnit < first + height && first < p.FirstUnit + p.Height) ||
        await db.AssetRelations.IgnoreQueryFilters().AnyAsync(r => r.SourceId == rack.Id && r.Kind == "rackMount" &&
            r.Id != except && r.FirstUnit < first + height && first < r.FirstUnit + r.Height, token);

    public async Task<ApiOperationResult> MoveMountAsync(Guid id, Guid mountId, MountPosition position, CancellationToken token)
    {
        var rack = await db.Assets.FirstOrDefaultAsync(a => a.Id == id && a.Type == AssetType.Rack, token);
        if (rack == null) return new(404);
        if (!await userContext.HasPermissionAsync(rack.OrganizationId, "assets", true, id)) return new(403);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        await LockAssetAsync(id, token);
        await db.Entry(rack).ReloadAsync(token);
        var mount = await db.AssetRelations.FirstOrDefaultAsync(r => r.Id == mountId && r.SourceId == id && r.Kind == "rackMount", token);
        if (mount == null) return new(404);
        if (!AssetRelation.Fits(rack.RackUnits, position.FirstUnit, position.Height, "both")) return new(400);
        if (await PositionOccupiedAsync(rack, position.FirstUnit, position.Height, mountId, token)) return new(409);
        mount.FirstUnit = position.FirstUnit;
        mount.Height = position.Height;
        mount.Face = "both";
        await db.SaveChangesAsync(token);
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
        if (device.Type is not (AssetType.Switch or AssetType.Rack) || !DevicePort.Valid(input.Ports) ||
            !RackPanel.Valid(input.Panels, device.RackUnits)) return new(400);
        var ports = input.Ports!;
        var panels = input.Panels!;
        if (device.Type == AssetType.Switch && panels.Count > 0 ||
            device.Type == AssetType.Rack && (ports.Count > 0 || input.ManagedSwitch)) return new(400);
        if (!input.ConfirmLoss && (ports.Count < device.Ports.Count ||
            device.Panels.Any(old => !panels.Any(p => p.Id == old.Id && p.Ports.Count >= old.Ports.Count)))) return new(409);
        if (panels.Count > 0)
        {
            var mounts = await db.AssetRelations.IgnoreQueryFilters().Where(r => r.SourceId == id && r.Kind == "rackMount")
                .Select(r => new { r.FirstUnit, r.Height }).ToListAsync(token);
            if (panels.Any(p => mounts.Any(r => r.FirstUnit < p.FirstUnit + p.Height && p.FirstUnit < r.FirstUnit + r.Height)))
                return new(409);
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
