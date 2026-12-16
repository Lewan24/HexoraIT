using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public record StartCount(Guid[] AssetIds);
public record CountAction(int Version, string Action, Guid? AssetId = null, Guid? FoundId = null);
public record CountHeader(Guid Id, DateTime StartedAt, DateTime? ClosedAt);
public record CountSheet(Guid Id, DateTime StartedAt, DateTime? ClosedAt, int Version, List<StocktakeRow> Rows, bool ClosedEarly);

public sealed class StocktakeService(AppDbContext db, ICurrentUserContext user)
{
    private IQueryable<Stocktake> Mine(Guid org) =>
        db.Stocktakes.Where(s => s.OrganizationId == org && s.UserId == user.UserId);

    private Task<bool> Allowed(Guid org) => user.HasPermissionAsync(org, "assets", write: true);

    public async Task<ApiOperationResult> ListAsync(Guid org, CancellationToken token)
    {
        if (!await Allowed(org)) return new(403);
        return new(200, await Mine(org).OrderByDescending(s => s.StartedAt)
            .Select(s => new CountHeader(s.Id, s.StartedAt, s.ClosedAt)).ToListAsync(token));
    }

    private async Task<ApiOperationResult> SheetAsync(Stocktake sheet, CancellationToken token)
    {
        // Recheck read access to every row, including historical reports.
        var ids = sheet.Rows.Select(r => r.AssetId).ToArray();
        var visible = (await db.Assets.Where(a => a.OrganizationId == sheet.OrganizationId && ids.Contains(a.Id))
            .Select(a => a.Id).ToListAsync(token)).ToHashSet();
        return new(200, new CountSheet(sheet.Id, sheet.StartedAt, sheet.ClosedAt, sheet.Version,
            sheet.Rows.Where(r => visible.Contains(r.AssetId)).ToList(),
            sheet.ClosedAt != null && sheet.Rows.Any(r => r.Expected && r.SeenAt == null)));
    }

    public async Task<ApiOperationResult> GetAsync(Guid org, Guid id, CancellationToken token)
    {
        if (!await Allowed(org)) return new(403);
        var sheet = await Mine(org).AsNoTracking().SingleOrDefaultAsync(s => s.Id == id, token);
        return sheet is null ? new(404) : await SheetAsync(sheet, token);
    }

    public async Task<ApiOperationResult> StartAsync(Guid org, StartCount input, CancellationToken token)
    {
        if (!await Allowed(org)) return new(403);
        if (input.AssetIds is not { Length: > 0 and <= 2000 }) return new(400);
        if (await Mine(org).AnyAsync(s => s.ClosedAt == null, token)) return new(409);
        var rows = await db.Assets.Where(a => a.OrganizationId == org && a.Type != AssetType.VirtualMachine &&
                input.AssetIds.Contains(a.Id)).OrderBy(a => a.Name).ThenBy(a => a.Id)
            .Select(a => new StocktakeRow(a.Id, a.Name, a.LocationId, a.Location, true, null, null, null)).ToListAsync(token);
        if (rows.Count != input.AssetIds.Length) return new(400);
        var sheet = new Stocktake { OrganizationId = org, UserId = user.UserId, Rows = rows };
        db.Stocktakes.Add(sheet);
        return await SaveAsync(sheet, token);
    }

    public async Task<ApiOperationResult> ChangeAsync(Guid org, Guid id, CountAction input, CancellationToken token)
    {
        if (!await Allowed(org)) return new(403);
        var sheet = await Mine(org).SingleOrDefaultAsync(s => s.Id == id, token);
        if (sheet is null) return new(404);
        if (sheet.ClosedAt != null || sheet.Version != input.Version) return new(409);
        if (input.Action == "close") sheet.ClosedAt = DateTime.UtcNow;
        else
        {
            if (input.Action is not ("scan" or "undo") || input.AssetId is not Guid key) return new(400);
            var asset = await db.Assets.SingleOrDefaultAsync(a => a.Id == key && a.OrganizationId == org &&
                a.Type != AssetType.VirtualMachine, token);
            if (asset is null) return new(404);
            var index = sheet.Rows.FindIndex(r => r.AssetId == key);
            var row = index < 0 ? new StocktakeRow(key, asset.Name, asset.LocationId, asset.Location, false) : sheet.Rows[index];
            if (input.Action == "undo")
            {
                if (row.SeenAt is null) return new(400);
                if (row.Expected) sheet.Rows[index] = row with { SeenAt = null, FoundId = null, Found = null };
                else sheet.Rows.RemoveAt(index);
            }
            else
            {
                if (row.SeenAt != null) return await SheetAsync(sheet, token);
                if (index < 0 && sheet.Rows.Count >= 4000) return new(400);
                string? found = null;
                if (input.FoundId is Guid place)
                {
                    var places = await db.AssetLocations.AsNoTracking().Where(p => p.OrganizationId == org)
                        .ToDictionaryAsync(p => p.Id, token);
                    found = AssetLocation.Path(place, places);
                    if (found is null) return new(400);
                }
                var scanned = row with { SeenAt = DateTime.UtcNow, FoundId = input.FoundId, Found = found };
                if (index < 0) sheet.Rows.Add(scanned);
                else sheet.Rows[index] = scanned;
            }
        }
        sheet.Version++;
        return await SaveAsync(sheet, token);
    }

    private async Task<ApiOperationResult> SaveAsync(Stocktake sheet, CancellationToken token)
    {
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        catch (DbUpdateException e) when (e.InnerException is Npgsql.PostgresException { SqlState: "23505" }) { return new(409); }
        return await SheetAsync(sheet, token);
    }
}
