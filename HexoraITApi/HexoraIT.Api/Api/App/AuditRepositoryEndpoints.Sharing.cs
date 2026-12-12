using System.Security.Cryptography;
using HexoraITApi.Application;
using HexoraITApi.Application.AuditRepository;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

internal static partial class AuditRepositoryEndpoints
{
    private static void MapSharingManagement(RouteGroupBuilder group)
    {
        group.MapGet("/shares", ListSharesAsync);
        group.MapPost("/shares", CreateShareAsync).Produces(StatusCodes.Status200OK).ProducesValidationProblem();
        group.MapPut("/shares/{linkId:guid}", EditShareAsync).Produces(StatusCodes.Status204NoContent).ProducesValidationProblem();
        group.MapPost("/shares/{linkId:guid}/action", ShareActionAsync);
        group.MapGet("/shares/{linkId:guid}/scope", ShareScopeAsync);
        group.MapDelete("/shares/{linkId:guid}/scope/{entryId:guid}", RevokeShareEntryAsync);
        group.MapGet("/shares/{linkId:guid}/blocks", ListBlocksAsync);
        group.MapPost("/shares/{linkId:guid}/blocks", BlockAsync);
    }

    private static async Task<IResult> ListSharesAsync(Guid orgId, Guid auditId, ICurrentUserContext user,
        AppDbContext db, AuditSharePolicy policy, AuditSessionCache cache, CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        var statistics = await user.HasPermissionAsync(orgId, "audit-statistics", false, auditId);
        var now = DateTime.UtcNow;
        var rows = await db.AuditShareLinks.AsNoTracking().Where(l => l.AuditId == auditId)
            .OrderByDescending(l => l.CreatedAt).Take(100).Select(l => new
            {
                l.Id, l.Code, l.Name, l.PublicTitle, l.PublicDescription, l.CreatedAt, l.ExpiresAt, l.CreatedBy,
                l.Enabled, l.Revoked, l.Preview, l.Download, l.Archive, l.DownloadLimit, l.DownloadsUsed, l.AllowedIps, l.DenialRedirect,
                ScopeCount = l.Entries.Count,
                Creator = db.Users.Where(u => u.Id == l.CreatedBy).Select(u => u.DisplayName).FirstOrDefault(),
                Views = statistics ? db.AuditShareEvents.Count(e => e.LinkId == l.Id && e.Action == "open" && e.Outcome == "success") : (int?)null,
                SuccessfulLogins = statistics ? db.AuditShareEvents.Count(e => e.LinkId == l.Id && e.Action == "authenticate" && e.Outcome == "success") : (int?)null,
                FailedLogins = statistics ? db.AuditShareEvents.Count(e => e.LinkId == l.Id && e.Action == "authenticate" && e.Outcome != "success") : (int?)null,
                Blocked = statistics ? db.AuditShareBlocks.Count(b => b.LinkId == l.Id && (b.Permanent || b.BlockedUntil > now)) : (int?)null,
                LastActivity = statistics ? db.AuditShareEvents.Where(e => e.LinkId == l.Id).Max(e => (DateTime?)e.CreatedAt) : null,
            }).ToArrayAsync(token);
        return Results.Ok(new
        {
            Available = policy.Options.Enabled && cache.Configured,
            DefaultLifetimeDays = Math.Clamp(policy.Options.DefaultLifetimeDays, 1, Math.Clamp(policy.Options.MaximumLifetimeDays, 1, 365)),
            MaximumLifetimeDays = Math.Clamp(policy.Options.MaximumLifetimeDays, 1, 365), Links = rows,
            CanCreate = await IsAuditOwnerAsync(orgId, auditId, user, db, token),
        });
    }

    private static async Task<IResult> CreateShareAsync(Guid orgId, Guid auditId, ShareInput input, ICurrentUserContext user,
        AppDbContext db, HttpContext context, AuditSessions sessions, AuditSharePolicy policy, AuditSessionCache cache,
        AuditShares shares, AuditMaterials materials, IPasswordHasher hasher, CancellationToken token)
    {
        if (!policy.Options.Enabled || !cache.Configured) return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
        if (!await CanManageSharesAsync(orgId, auditId, true, user, db, token) ||
            !await IsAuditOwnerAsync(orgId, auditId, user, db, token)) return Results.Forbid();
        if (!AuditShares.ValidPassword(input.Password) || input.Password == input.AuditPassword || input.Password == input.AccountPassword ||
            input.WholeRepository && !input.ConfirmWholeRepository)
            return Results.BadRequest("Choose a unique link password and confirm the share scope.");
        var link = new AuditShareLink
        {
            Id = Guid.NewGuid(), AuditId = auditId, Code = AuditShares.NewCode(), CreatedBy = user.UserId,
            CreatedAt = DateTime.UtcNow, Enabled = true, Generation = Guid.NewGuid(), Revision = Guid.NewGuid(),
        };
        var invalidSettings = ApplyShareSettings(link, input, policy);
        if (invalidSettings is not null) return invalidSettings;
        if (await db.AuditShareLinks.CountAsync(l => l.AuditId == auditId && !l.Revoked, token) >= 50)
            return Results.Conflict("The audit has reached its active link limit.");
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var failure = await ConfirmAsync(auditId, user.UserId, input.AuditPassword, input.AccountPassword, access, db, cache, hasher, token);
        if (failure is not null) return failure;
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        var key = RandomNumberGenerator.GetBytes(AuditCryptography.KeySize);
        try
        {
            shares.Wrap(link, input.Password!, key);
            if (!await shares.SnapshotAsync(link, row, access.Key, key, input.WholeRepository, input.MaterialIds, materials, token))
                return Results.BadRequest("Select at least one valid file.");
            db.AuditShareLinks.Add(link);
            shares.Record(link.Id, context, "link_created", "success", actor: user.UserId);
            if (!await CommitAsync(row, db, token)) return ConcurrentChange();
            await sessions.TouchAsync(access.Session, token);
            return Results.Ok(new { link.Id, link.Code, link.ExpiresAt });
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    private static async Task<IResult> EditShareAsync(Guid orgId, Guid auditId, Guid linkId, ShareInput input,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditSharePolicy policy, AuditShares shares,
        CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        var link = await db.AuditShareLinks.SingleOrDefaultAsync(l => l.AuditId == auditId && l.Id == linkId && !l.Revoked, token);
        if (link is null) return Results.NotFound();
        var invalidSettings = ApplyShareSettings(link, input, policy);
        if (invalidSettings is not null) return invalidSettings;
        link.Generation = Guid.NewGuid();
        shares.Record(link.Id, context, "link_edited", "success", actor: user.UserId);
        if (!await SaveShareAsync(link, db, token)) return ConcurrentChange();
        await shares.RevokeSessionsAsync(link.Id, token);
        return Results.NoContent();
    }

    private static async Task<IResult> ShareActionAsync(Guid orgId, Guid auditId, Guid linkId, ShareAction input,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditShares shares, AuditSharePolicy policy,
        AuditSessionCache cache, IPasswordHasher hasher, CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        var link = await db.AuditShareLinks.SingleOrDefaultAsync(l => l.AuditId == auditId && l.Id == linkId && !l.Revoked, token);
        if (link is null) return Results.NotFound();
        switch (input.Action)
        {
            case "disable": link.Enabled = false; break;
            case "enable":
                if (!policy.Options.Enabled || !cache.Configured || link.ExpiresAt <= DateTime.UtcNow) return Results.Conflict();
                link.Enabled = true;
                break;
            case "rotate-url":
                link.Code = AuditShares.NewCode();
                break;
            case "revoke":
                link.Revoked = true;
                link.Enabled = false;
                link.WrappedKey = [];
                db.AuditShareEntries.RemoveRange(await db.AuditShareEntries.Where(e => e.LinkId == linkId).ToArrayAsync(token));
                break;
            case "change-password":
                if (!await IsAuditOwnerAsync(orgId, auditId, user, db, token)) return Results.Forbid();
                if (!AuditShares.ValidPassword(input.PreviousPassword) || !AuditShares.ValidPassword(input.NewPassword) ||
                    input.NewPassword == input.PreviousPassword || input.NewPassword == input.AccountPassword ||
                    input.AccountPassword is not { Length: > 0 and <= 1024 }) return Results.BadRequest("Confirm the account and link passwords.");
                if (!await cache.PermitUnlockAsync(auditId, user.UserId)) return Results.StatusCode(StatusCodes.Status429TooManyRequests);
                var account = await db.Users.Where(u => u.Id == user.UserId).Select(u => new { u.PasswordHash, u.PasswordSalt }).SingleAsync(token);
                if (!hasher.Verify(input.AccountPassword, account.PasswordHash, account.PasswordSalt))
                    return Results.BadRequest("Password confirmation failed.");
                var key = AuditShares.Unwrap(link, input.PreviousPassword!);
                if (key is null) return Results.BadRequest("Password confirmation failed.");
                try { shares.Wrap(link, input.NewPassword!, key); }
                finally { CryptographicOperations.ZeroMemory(key); }
                break;
            default: return Results.BadRequest();
        }
        link.Generation = Guid.NewGuid();
        shares.Record(link.Id, context, "link_" + input.Action, "success", actor: user.UserId);
        if (!await SaveShareAsync(link, db, token)) return ConcurrentChange();
        await shares.RevokeSessionsAsync(link.Id, token);
        return Results.Ok(new { link.Code });
    }

    private static async Task<IResult> ShareScopeAsync(Guid orgId, Guid auditId, Guid linkId,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditSessions sessions, AuditMaterials materials,
        CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, false, user, db, token)) return Results.Forbid();
        using var access = await sessions.ReadAsync(auditId, user.UserId, context, token);
        if (access is null) return Locked();
        var row = await CurrentKeyAsync(db, access, token);
        if (row is null) return Locked();
        if (!await db.AuditShareLinks.AnyAsync(l => l.Id == linkId && l.AuditId == auditId && !l.Revoked, token))
            return Results.NotFound();
        var entries = await db.AuditShareEntries.AsNoTracking().Where(e => e.LinkId == linkId).ToArrayAsync(token);
        var source = await materials.Entries(auditId).AsNoTracking().ToDictionaryAsync(e => e.Id, token);
        await sessions.TouchAsync(access.Session, token);
        return Results.Ok(entries.Where(e => source.ContainsKey(e.MaterialId)).Select(e => new
        {
            e.Id, e.ParentId, IsFolder = e.VersionId is null,
            Name = AuditMaterials.ReadMetadata(source[e.MaterialId], row, access.Key).Name,
        }).ToArray());
    }

    private static async Task<IResult> RevokeShareEntryAsync(Guid orgId, Guid auditId, Guid linkId, Guid entryId,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditShares shares, CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, true, user, db, token)) return Results.Forbid();
        var link = await db.AuditShareLinks.Include(l => l.Entries)
            .SingleOrDefaultAsync(l => l.Id == linkId && l.AuditId == auditId && !l.Revoked, token);
        if (link is null || !link.Entries.Any(e => e.Id == entryId)) return Results.NotFound();
        var byParent = link.Entries.ToLookup(e => e.ParentId);
        var selected = new HashSet<Guid>();
        var pending = new Queue<Guid>();
        pending.Enqueue(entryId);
        while (pending.TryDequeue(out var id))
            if (selected.Add(id)) foreach (var child in byParent[id]) pending.Enqueue(child.Id);
        db.AuditShareEntries.RemoveRange(link.Entries.Where(e => selected.Contains(e.Id)));
        shares.Record(link.Id, context, "scope_removed", "success", entry: entryId, actor: user.UserId);
        return await SaveShareAsync(link, db, token) ? Results.NoContent() : ConcurrentChange();
    }

    private static async Task<IResult> ListBlocksAsync(Guid orgId, Guid auditId, Guid linkId, int? page,
        ICurrentUserContext user, AppDbContext db, CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, false, user, db, token) ||
            !await user.HasPermissionAsync(orgId, "audit-blocks", false, auditId)) return Results.Forbid();
        if (!await db.AuditShareLinks.AnyAsync(l => l.Id == linkId && l.AuditId == auditId, token)) return Results.NotFound();
        var rows = await db.AuditShareBlocks.AsNoTracking().Where(l => l.LinkId == linkId)
            .OrderByDescending(l => l.BlockedAt).ThenBy(l => l.Address).Skip(Math.Clamp((page ?? 1) - 1, 0, 1000) * 50)
            .Take(51).ToArrayAsync(token);
        return Results.Ok(new { Items = rows.Take(50), More = rows.Length > 50 });
    }

    private static async Task<IResult> BlockAsync(Guid orgId, Guid auditId, Guid linkId, BlockInput input,
        ICurrentUserContext user, AppDbContext db, HttpContext context, AuditShares shares, AuditSharePolicy policy,
        CancellationToken token)
    {
        if (!await CanManageSharesAsync(orgId, auditId, true, user, db, token) ||
            !await user.HasPermissionAsync(orgId, "audit-blocks", true, auditId)) return Results.Forbid();
        if (!await db.AuditShareLinks.AnyAsync(l => l.Id == linkId && l.AuditId == auditId, token)) return Results.NotFound();
        if (!IpSubnetRange.TryAddress(input.Address, out var address) || input.Minutes is < 1 or > 10080) return Results.BadRequest();
        var ip = address.ToString();
        await using var transaction = await db.Database.BeginTransactionAsync(token);
        if (input.Unblock)
            await db.AuditShareBlocks.Where(b => b.LinkId == linkId && b.Address == ip).ExecuteDeleteAsync(token);
        else
        {
            var now = DateTime.UtcNow;
            var until = now.AddMinutes(input.Minutes ?? Math.Clamp(policy.Options.BlockMinutes, 1, 10080));
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO "AuditShareBlocks" ("LinkId","Address","Failures","WindowEndsAt","BlockedAt","BlockedUntil","Permanent","Reason")
                VALUES ({linkId}, {ip}, 0, {now}, {now}, {until}, {input.Permanent}, 'manual')
                ON CONFLICT ("LinkId","Address") DO UPDATE SET
                    "BlockedAt" = {now}, "BlockedUntil" = {until}, "Permanent" = {input.Permanent}, "Reason" = 'manual'
                """, token);
        }
        shares.Record(linkId, context, input.Unblock ? "ip_unblocked" : "ip_blocked", "success", actor: user.UserId, targetAddress: ip);
        await db.SaveChangesAsync(token);
        await transaction.CommitAsync(token);
        return Results.NoContent();
    }

    private static IResult? ApplyShareSettings(AuditShareLink link, ShareInput input, AuditSharePolicy policy)
    {
        var now = DateTime.UtcNow;
        var maxDays = Math.Clamp(policy.Options.MaximumLifetimeDays, 1, 365);
        var expires = input.ExpiresAt?.UtcDateTime ?? now.AddDays(Math.Clamp(policy.Options.DefaultLifetimeDays, 1, maxDays));
        var errors = new Dictionary<string, string[]>();
        if (input.Name?.Trim().Length is not (> 0 and <= 160))
            errors["name"] = ["Enter an internal name of up to 160 characters."];
        if (input.PublicTitle?.Trim().Length is not (> 0 and <= 160))
            errors["publicTitle"] = ["Enter a public audit name of up to 160 characters."];
        if (input.PublicDescription?.Length > 2000)
            errors["publicDescription"] = ["Use up to 2,000 characters for the public description."];
        if (expires <= now) errors["expiresAt"] = ["Choose an expiration date in the future."];
        else if (expires > now.AddDays(maxDays)) errors["expiresAt"] = ["The expiration date exceeds the maximum link lifetime."];
        if (!input.Preview && !input.Download && !input.Archive)
            errors["permissions"] = ["Enable preview, file downloads, or ZIP download."];
        if (input.DownloadLimit is <= 0 or > 100000)
            errors["downloadLimit"] = ["Enter a download limit from 1 to 100,000 or leave it empty."];
        if (!AuditSharePolicy.TryNormalizeIps(input.AllowedIps, out var ips))
            errors["allowedIps"] = ["Use up to 100 valid IP addresses or CIDR ranges."];
        var redirect = policy.Redirect(input.DenialRedirect);
        if (!string.IsNullOrWhiteSpace(input.DenialRedirect) && redirect is null)
            errors["denialRedirect"] = ["Use an approved HTTPS address or an approved internal path."];
        if (errors.Count != 0) return Results.ValidationProblem(errors);
        link.Name = input.Name!.Trim();
        link.PublicTitle = input.PublicTitle!.Trim();
        link.PublicDescription = input.PublicDescription?.Trim() ?? "";
        link.ExpiresAt = expires;
        link.Preview = input.Preview;
        link.Download = input.Download;
        link.Archive = input.Archive;
        link.DownloadLimit = input.DownloadLimit;
        link.AllowedIps = ips;
        link.DenialRedirect = redirect;
        return null;
    }

    private static async Task<bool> IsAuditOwnerAsync(Guid orgId, Guid auditId, ICurrentUserContext user, AppDbContext db, CancellationToken token) =>
        await user.GetRoleAsync(orgId) == OrgRole.Owner ||
        await db.OrganizationAudits.AnyAsync(a => a.Id == auditId && a.OrganizationId == orgId && a.CreatedById == user.UserId, token);

    private static async Task<bool> CanManageSharesAsync(Guid orgId, Guid auditId, bool write,
        ICurrentUserContext user, AppDbContext db, CancellationToken token) =>
        await AuthorizedAsync(orgId, auditId, false, user, db, token) &&
        await user.HasPermissionAsync(orgId, "audit-sharing", write, auditId);

    private static async Task<bool> SaveShareAsync(AuditShareLink link, AppDbContext db, CancellationToken token)
    {
        link.Revision = Guid.NewGuid();
        try { await db.SaveChangesAsync(token); return true; }
        catch (DbUpdateConcurrencyException) { return false; }
    }

    private sealed record ShareInput(string? Name, string? PublicTitle, string? PublicDescription, DateTimeOffset? ExpiresAt,
        bool Preview, bool Download, bool Archive, int? DownloadLimit, string[]? AllowedIps, string? DenialRedirect, bool WholeRepository,
        bool ConfirmWholeRepository, Guid[]? MaterialIds, string? Password, string? AuditPassword, string? AccountPassword);
    private sealed record ShareAction(string Action, string? PreviousPassword, string? NewPassword, string? AccountPassword);
    private sealed record BlockInput(string? Address, int? Minutes, bool Permanent, bool Unblock);
}
