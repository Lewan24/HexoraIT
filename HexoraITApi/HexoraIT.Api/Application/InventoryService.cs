using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public record InventoryInput(string Number, string Name, DateOnly? ReceivedOn, decimal? UnitValue, int Quantity,
    List<InventoryField> Fields, List<Guid> AssetIds, int Version = 0);
public record InventoryDto(Guid Id, string Number, string Name, DateOnly? ReceivedOn, decimal? UnitValue,
    int Quantity, List<InventoryField> Fields, List<Guid> AssetIds, int Version, int? SortIndex);

public sealed class InventoryService(AppDbContext db, ICurrentUserContext user)
{
    internal static string Key(string value) => value.Trim().Normalize().ToUpperInvariant();
    internal static bool Valid(string? number, string? name, decimal? price, int quantity, List<InventoryField>? fields) =>
        !string.IsNullOrWhiteSpace(number) && number.Length <= 100 && !string.IsNullOrWhiteSpace(name) && name.Length <= 200 &&
        quantity is >= 1 and <= 1000000 && (price is null || price is >= 0 and < 10000000000m && decimal.Round(price.Value, 2) == price) &&
        ValidFields(fields);

    internal static bool ValidFields(List<InventoryField>? fields) =>
        fields is { Count: <= 40 } && fields.All(f => f != null && !string.IsNullOrWhiteSpace(f.Label) &&
            f.Label.Length <= 80 && f.Value is { Length: <= 1000 }) &&
        fields.Select(f => Key(f.Label)).Distinct().Count() == fields.Count;

    public async Task<ApiOperationResult> ListAsync(Guid org, PaginationParameters? pagination, CancellationToken token)
    {
        if (!await user.HasPermissionAsync(org, "inventory")) return new(403);
        if (!Pagination.TryResolve(pagination, out var window)) return new(400);
        var query = db.InventoryEntries.AsNoTracking().Where(e => e.OrganizationId == org);
        var count = await query.CountAsync(token);
        var items = await query.OrderBy(e => e.SortIndex ?? int.MaxValue).ThenBy(e => e.NumberKey).ThenBy(e => e.Id).Skip(window.Offset).Take(window.PageSize)
            .Select(e => new InventoryDto(e.Id, e.Number, e.Name, e.ReceivedOn, e.UnitValue, e.Quantity, e.Fields, e.AssetIds, e.Version, e.SortIndex))
            .ToListAsync(token);
        await AssetLinks.FilterAsync(db, items.Select(e => e.AssetIds), token);
        return new(200, items, Pagination: new(count, window));
    }

    public async Task<ApiOperationResult> HistoryAsync(Guid id, int page, CancellationToken token)
    {
        if (page is < 1 or > 1000000) return new(400);
        var item = await db.InventoryEntries.AsNoTracking().FirstOrDefaultAsync(e => e.Id == id, token);
        if (item == null) return new(404);
        var rows = item.Revisions.AsEnumerable().Reverse().Skip((page - 1) * 20).Take(20).ToList();
        await AssetLinks.FilterAsync(db, rows.Select(r => r.AssetIds), token);
        return new(200, rows);
    }

    internal static async Task LockAsync(AppDbContext db, Guid org, CancellationToken token)
    {
        if (db.Database.IsNpgsql())
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({$"inventory:{org}"}, 0))", token);
    }

    public async Task<ApiOperationResult> SaveAsync(Guid org, Guid? id, InventoryInput dto, CancellationToken token)
    {
        if (!await user.HasPermissionAsync(org, "inventory", true, id)) return new(403);
        if (!Valid(dto.Number, dto.Name, dto.UnitValue, dto.Quantity, dto.Fields) || dto.AssetIds is null) return new(400);
        await using var tx = await db.Database.BeginTransactionAsync(token);
        await LockAsync(db, org, token);
        var entry = id.HasValue ? await db.InventoryEntries.SingleOrDefaultAsync(e => e.Id == id && e.OrganizationId == org, token)
            : new InventoryEntry { OrganizationId = org };
        if (entry == null) return new(404);
        if (entry.Version != dto.Version) return new(409);
        var number = Key(dto.Number);
        var other = db.InventoryEntries.IgnoreQueryFilters().Where(e => e.OrganizationId == org && e.Id != entry.Id);
        if (await other.AnyAsync(e => e.NumberKey == number, token)) return new(409);
        if (!await AssetLinks.SetAsync(db, entry, dto.AssetIds, token) || entry.AssetIds.Count > dto.Quantity) return new(400);
        if (entry.AssetIds.Count > 0 && (await other.Select(e => e.AssetIds).ToListAsync(token)).Any(ids => ids.Intersect(entry.AssetIds).Any()))
            return new(409);
        entry.Name = dto.Name.Trim();
        entry.Number = dto.Number.Trim();
        entry.NumberKey = number;
        entry.Quantity = dto.Quantity;
        entry.UnitValue = dto.UnitValue;
        entry.ReceivedOn = dto.ReceivedOn;
        entry.Fields = dto.Fields.Select(f => f with { Label = f.Label.Trim() }).ToList();
        entry.Version++;
        var actor = await db.Users.Where(u => u.Id == user.UserId).Select(u => u.DisplayName).SingleAsync(token);
        entry.Revisions.Add(new(DateTime.UtcNow, actor, entry.Number, entry.Name, entry.ReceivedOn,
            entry.UnitValue, entry.Quantity, entry.Fields, [..entry.AssetIds]));
        if (!id.HasValue) db.InventoryEntries.Add(entry);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        await tx.CommitAsync(token);
        return new(200, entry.Id);
    }

    public async Task<ApiOperationResult> DeleteAsync(Guid id, int version, CancellationToken token)
    {
        var entry = await db.InventoryEntries.SingleOrDefaultAsync(e => e.Id == id, token);
        if (entry == null) return new(404);
        if (!await user.HasPermissionAsync(entry.OrganizationId, "inventory", true, id)) return new(403);
        if (entry.Version != version || entry.AssetIds.Count != 0) return new(409);
        db.Remove(entry);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        return new(204);
    }
}
