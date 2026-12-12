using System.Globalization;
using System.Text;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static void MapShareStatistics(RouteGroupBuilder group)
    {
        group.MapGet("/shares/{linkId:guid}/statistics", StatisticsAsync);
        group.MapGet("/shares/{linkId:guid}/events", ShareEventsAsync);
        group.MapGet("/shares/{linkId:guid}/events.csv", ExportEventsAsync);
    }

    private static async Task<IResult> StatisticsAsync(Guid orgId, Guid auditId, Guid linkId, [AsParameters] ShareFilters filters,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await CanReadStatisticsAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        if (!await db.AuditShareLinks.AnyAsync(l => l.AuditId == auditId && l.Id == linkId, token)) return Results.NotFound();
        if (!TryFilter(db, linkId, filters, out var query, out var bounds)) return Results.BadRequest("Invalid event filters.");
        var counts = await query.GroupBy(e => new { e.Action, e.Outcome })
            .Select(g => new Counter(g.Key.Action, g.Key.Outcome, g.LongCount())).ToListAsync(token);
        var timeline = await query.GroupBy(e => new { Day = e.CreatedAt.Date, e.Action, e.Outcome })
            .Select(g => new TimelineCount(g.Key.Day, g.Key.Action, g.Key.Outcome, g.LongCount())).ToListAsync(token);
        if (string.IsNullOrEmpty(filters.Ip))
        {
            var dayFrom = DateOnly.FromDateTime(bounds.From);
            var dayTo = DateOnly.FromDateTime(bounds.To);
            var rollups = db.AuditShareDaily.AsNoTracking().Where(e => e.LinkId == linkId && e.Day >= dayFrom && e.Day < dayTo);
            if (!string.IsNullOrWhiteSpace(filters.Action)) rollups = rollups.Where(e => e.Action == filters.Action);
            if (!string.IsNullOrWhiteSpace(filters.Outcome)) rollups = rollups.Where(e => e.Outcome == filters.Outcome);
            foreach (var row in await rollups.ToArrayAsync(token))
            {
                timeline.Add(new(row.Day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), row.Action, row.Outcome, row.Count));
                counts.Add(new(row.Action, row.Outcome, row.Count));
            }
        }

        long Count(string action, string? outcome = null) =>
            counts.Where(e => e.Action == action && (outcome is null || e.Outcome == outcome)).Sum(e => e.Count);

        var unique = await query.Where(e => e.ActorId == null && e.Address != "")
            .Select(e => e.Address).Distinct().LongCountAsync(token);
        var now = DateTime.UtcNow;
        var blocks = await db.AuditShareBlocks.Where(b => b.LinkId == linkId && (b.Permanent || b.BlockedUntil > now)).CountAsync(token);
        return Results.Ok(new
        {
            Views = Count("open", "success"),
            SuccessfulLogins = Count("authenticate", "success"),
            FailedLogins = Count("authenticate") - Count("authenticate", "success"),
            UniqueAddresses = unique,
            FilesDownloaded = Count("download", "success"),
            ArchivesDownloaded = Count("archive", "success"),
            ActiveBlocks = blocks,
            LastActivity = await query.MaxAsync(e => (DateTime?)e.CreatedAt, token),
            Timeline = timeline.GroupBy(e => e.Day).OrderBy(g => g.Key)
                .Select(g => new
                {
                    Day = g.Key,
                    Views = g.Where(e => e.Action == "open" && e.Outcome == "success").Sum(e => e.Count),
                    Downloads = g.Where(e => (e.Action is "download" or "archive") && e.Outcome == "success").Sum(e => e.Count),
                    FailedLogins = g.Where(e => e.Action == "authenticate" && e.Outcome != "success").Sum(e => e.Count),
                }),
        });
    }

    private static async Task<IResult> ShareEventsAsync(Guid orgId, Guid auditId, Guid linkId, [AsParameters] ShareFilters filters,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await CanReadStatisticsAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        if (!await db.AuditShareLinks.AnyAsync(l => l.AuditId == auditId && l.Id == linkId, token)) return Results.NotFound();
        if (!TryFilter(db, linkId, filters, out var query, out _) || filters.Page is < 1 or > 10000)
            return Results.BadRequest("Invalid event filters.");
        var rows = await query.OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id)
            .Skip(((filters.Page ?? 1) - 1) * 50).Take(51).ToArrayAsync(token);
        return Results.Ok(new { Items = rows.Take(50), More = rows.Length > 50 });
    }

    private static async Task<IResult> ExportEventsAsync(Guid orgId, Guid auditId, Guid linkId, [AsParameters] ShareFilters filters,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditShares shares, CancellationToken token)
    {
        if (!await CanReadStatisticsAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        if (!await db.AuditShareLinks.AnyAsync(l => l.AuditId == auditId && l.Id == linkId, token)) return Results.NotFound();
        if (!TryFilter(db, linkId, filters, out var query, out _)) return Results.BadRequest("Invalid event filters.");
        if (await query.CountAsync(token) > 50000) return Results.Conflict("Narrow the report to at most 50,000 events.");
        shares.Record(linkId, context, "statistics_exported", "success", actor: user.UserId);
        await db.SaveChangesAsync(token);
        return await StreamAsync(context, "audit-link-events.csv", "text/csv; charset=utf-8", false, async (output, abort) =>
        {
            await using var writer = new StreamWriter(output, new UTF8Encoding(true), leaveOpen: true);
            await writer.WriteLineAsync("timestamp,action,outcome,ip,target_ip,user_agent,session_id,entry_id,actor_id".AsMemory(), abort);
            await foreach (var row in query.OrderByDescending(e => e.CreatedAt).ThenByDescending(e => e.Id).Take(50000)
                .AsAsyncEnumerable().WithCancellation(abort))
            {
                var fields = new[]
                {
                    row.CreatedAt.ToString("O", CultureInfo.InvariantCulture), row.Action, row.Outcome,
                    row.Address, row.TargetAddress, row.UserAgent, row.SessionId?.ToString(), row.EntryId?.ToString(), row.ActorId?.ToString(),
                };
                await writer.WriteLineAsync(string.Join(',', fields.Select(CsvCell)).AsMemory(), abort);
            }
            await writer.FlushAsync(abort);
        }, token);
    }

    internal static string CsvCell(string? value)
    {
        var safe = value ?? "";
        var trimmed = safe.TrimStart();
        if (safe.StartsWith('\t') || safe.StartsWith('\r') || trimmed.Length != 0 && trimmed[0] is '=' or '+' or '-' or '@')
            safe = "'" + safe;
        return "\"" + safe.Replace("\"", "\"\"") + "\"";
    }

    private static bool TryFilter(AppDbContext db, Guid linkId, ShareFilters filters, out IQueryable<AuditShareEvent> rows,
        out (DateTime From, DateTime To) bounds)
    {
        var now = DateTime.UtcNow.Date;
        rows = db.AuditShareEvents.AsNoTracking().Where(e => e.LinkId == linkId);
        bounds = (now.AddDays(-29), now.AddDays(1));
        if (filters.Action?.Length > 50 || filters.Outcome?.Length > 50) return false;
        if (filters.From is { Length: > 0 } && !DateTime.TryParseExact(filters.From, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out bounds.From)) return false;
        if (filters.To is { Length: > 0 })
        {
            if (!DateTime.TryParseExact(filters.To, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var day) || day >= DateTime.MaxValue.Date) return false;
            bounds.To = day.AddDays(1);
        }
        if (bounds.To <= bounds.From || (bounds.To - bounds.From).TotalDays > 366) return false;
        var (from, to) = bounds;
        rows = rows.Where(e => e.CreatedAt >= from && e.CreatedAt < to);
        if (!string.IsNullOrWhiteSpace(filters.Action)) rows = rows.Where(e => e.Action == filters.Action);
        if (!string.IsNullOrWhiteSpace(filters.Outcome)) rows = rows.Where(e => e.Outcome == filters.Outcome);
        if (!string.IsNullOrWhiteSpace(filters.Ip))
        {
            if (!IpSubnetRange.TryAddress(filters.Ip, out var address)) return false;
            var canonical = address.ToString();
            rows = rows.Where(e => e.Address == canonical || e.TargetAddress == canonical);
        }
        return true;
    }

    private static async Task<bool> CanReadStatisticsAsync(Guid orgId, Guid auditId, ICurrentUserContext user,
        AppDbContext db, CancellationToken token) =>
        await CanManageSharesAsync(orgId, auditId, false, user, db, token) &&
        await user.HasPermissionAsync(orgId, "audit-statistics", false, auditId);

    private sealed record ShareFilters(string? From, string? To, string? Ip, string? Action, string? Outcome, int? Page);
    private sealed record Counter(string Action, string Outcome, long Count);
    private sealed record TimelineCount(DateTime Day, string Action, string Outcome, long Count);
}
