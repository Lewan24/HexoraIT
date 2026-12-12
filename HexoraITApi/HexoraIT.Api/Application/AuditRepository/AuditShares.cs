using System.Security.Cryptography;
using System.Text;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application.AuditRepository;

internal sealed record PublicMaterial(Guid Id, Guid? ParentId, string Name, bool Folder, long? Size);

internal sealed class AuditShares(AppDbContext db, AuditSessionCache cache, AuditSharePolicy policy,
    IOptions<AuditRepositoryOptions> cryptoOptions)
{
    private static readonly byte[] DummySalt = RandomNumberGenerator.GetBytes(AuditCryptography.SaltSize);
    private static readonly byte[] DummyEnvelope = RandomNumberGenerator.GetBytes(60);
    private static readonly byte[] DummyContext = new byte[50];

    public static string NewCode() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    public static bool ValidCode(string? code) => code is { Length: 43 } &&
        code.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '_' or '-');
    public static bool ValidPassword(string? password) =>
        AuditKeys.ValidPassword(password) && password!.Length >= 20 && password.Distinct().Take(8).Count() >= 8;

    public IQueryable<AuditShareLink> AccessibleLinks() => db.AuditShareLinks.AsNoTracking().Where(link =>
        db.Organizations.Any(o =>
            o.Id == link.Audit.OrganizationId && !o.IsArchived));

    public async Task<bool> IsVisibleAsync(Guid linkId, CancellationToken token)
    {
        var modules = await AccessibleLinks().Where(link => link.Id == linkId)
            .Join(db.Organizations, link => link.Audit.OrganizationId, org => org.Id, (_, org) => org.HiddenModules)
            .SingleOrDefaultAsync(token);
        return modules is not null && !modules.Contains("audit-history");
    }

    public void Wrap(AuditShareLink link, string password, byte[] key)
    {
        link.Salt = RandomNumberGenerator.GetBytes(AuditCryptography.SaltSize);
        link.Iterations = cryptoOptions.Value.KdfIterations;
        var kek = AuditCryptography.DeriveKey(password, link.Salt, link.Iterations);
        try { link.WrappedKey = AuditCryptography.Protect(kek, key, LinkContext(link)); }
        finally { CryptographicOperations.ZeroMemory(kek); }
    }

    public static byte[]? Unwrap(AuditShareLink? link, string password)
    {
        var kek = AuditCryptography.DeriveKey(password, link?.Salt ?? DummySalt,
            link?.Iterations ?? AuditCryptography.DefaultIterations);
        try
        {
            return AuditCryptography.Unprotect(kek, link?.WrappedKey ?? DummyEnvelope, link is null ? DummyContext : LinkContext(link));
        }
        catch (CryptographicException) { return null; }
        finally { CryptographicOperations.ZeroMemory(kek); }
    }

    private static byte[] LinkContext(AuditShareLink link) => AuditCryptography.Context(5, link.AuditId, link.Id, link.Id);

    public static byte[] GetFileKey(AuditShareEntry entry, byte[] linkKey) =>
        AuditCryptography.Unprotect(linkKey, entry.WrappedKey!, AuditCryptography.Context(6, entry.LinkId, entry.Id, entry.VersionId!.Value));

    public static string ReadName(AuditShareEntry entry, byte[] linkKey)
    {
        var bytes = AuditCryptography.Unprotect(linkKey, entry.Metadata, AuditCryptography.Context(7, entry.LinkId, entry.Id, entry.LinkId));
        try { return Encoding.UTF8.GetString(bytes); }
        finally { CryptographicOperations.ZeroMemory(bytes); }
    }

    public async Task<bool> SnapshotAsync(AuditShareLink link, AuditKey row, byte[] key, byte[] linkKey, bool all,
        Guid[]? ids, AuditMaterials materials, CancellationToken token)
    {
        var items = await materials.Entries(link.AuditId).AsNoTracking()
            .Select(m => new { Material = m, Version = m.Versions.OrderByDescending(v => v.Number).FirstOrDefault() })
            .ToListAsync(token);
        var byId = items.ToDictionary(entry => entry.Material.Id);
        var children = items.ToLookup(entry => entry.Material.ParentId);
        var selected = new HashSet<Guid>();
        if (all) selected.UnionWith(byId.Keys);
        else
        {
            if (ids is not { Length: > 0 and <= 5000 }) return false;
            var queue = new Queue<Guid>(ids);
            while (queue.TryDequeue(out var id))
            {
                if (!byId.ContainsKey(id)) return false;
                if (!selected.Add(id)) continue;
                foreach (var child in children[id]) queue.Enqueue(child.Material.Id);
            }
        }
        if (!selected.Any(id => byId[id].Version is not null)) return false;

        var entryIds = selected.ToDictionary(id => id, _ => Guid.NewGuid());
        foreach (var id in selected)
        {
            token.ThrowIfCancellationRequested();
            var item = byId[id];
            var entry = new AuditShareEntry
            {
                Id = entryIds[id], LinkId = link.Id, MaterialId = id, VersionId = item.Version?.Id,
                ParentId = item.Material.ParentId is { } parent && entryIds.TryGetValue(parent, out var delegated) ? delegated : null,
            };
            var name = Encoding.UTF8.GetBytes(AuditMaterials.ReadMetadata(item.Material, row, key).Name);
            try { entry.Metadata = AuditCryptography.Protect(linkKey, name, AuditCryptography.Context(7, link.Id, entry.Id, link.Id)); }
            finally { CryptographicOperations.ZeroMemory(name); }
            if (item.Version is { } version)
            {
                var dek = AuditCryptography.Unprotect(key, version.WrappedKey,
                    AuditCryptography.Context(2, row.AuditId, version.Id, version.KeyId));
                try { entry.WrappedKey = AuditCryptography.Protect(linkKey, dek, AuditCryptography.Context(6, link.Id, entry.Id, version.Id)); }
                finally { CryptographicOperations.ZeroMemory(dek); }
            }
            link.Entries.Add(entry);
        }
        return true;
    }

    public async Task<(AuditShareSession Session, string Token)> OpenAsync(AuditShareLink link, string ip, byte[] key,
        CancellationToken token)
    {
        var now = DateTime.UtcNow;
        var secret = AuditSessions.NewToken();
        var session = new AuditShareSession
        {
            Id = Guid.NewGuid(), LinkId = link.Id, Generation = link.Generation, TokenHash = secret.Hash, Address = ip,
            ExpiresAt = new(Math.Min(now.AddMinutes(Math.Clamp(policy.Options.SessionMinutes, 1, 60)).Ticks, link.ExpiresAt.Ticks), DateTimeKind.Utc),
        };
        await cache.StoreAsync(CacheRow(session), key);
        db.AuditShareSessions.Add(session);
        try { await db.SaveChangesAsync(token); }
        catch { await cache.DeleteAsync(session.Id); throw; }
        return (session, secret.Token);
    }

    public async Task<PublicLease?> ReadAsync(HttpContext context, CancellationToken token)
    {
        if (!policy.Options.Enabled || !cache.Configured ||
            !AuditSessions.TryTokenHash(context.Request.Headers["X-Public-Audit-Session"].ToString(), out var hash)) return null;
        var now = DateTime.UtcNow;
        var address = AuditSharePolicy.Address(context);
        var session = await db.AuditShareSessions.AsNoTracking().Include(s => s.Link)
            .SingleOrDefaultAsync(s => s.TokenHash == hash && s.ExpiresAt > now && s.Address == address &&
                s.Link.Enabled && !s.Link.Revoked && s.Link.ExpiresAt > now && s.Generation == s.Link.Generation &&
                AccessibleLinks().Any(l => l.Id == s.LinkId), token);
        if (session is null || !await IsVisibleAsync(session.LinkId, token) || !AuditSharePolicy.Allows(session.Link, address) ||
            await AuditSharePolicy.BlockedAsync(db, session.LinkId, address, now, token)) return null;
        var key = await cache.LoadAsync(CacheRow(session));
        return key is null ? null : new(session, key);
    }

    internal static AuditUnlockSession CacheRow(AuditShareSession row) => new()
    {
        Id = row.Id, AuditId = row.LinkId, Generation = row.Generation, ExpiresAt = row.ExpiresAt, AbsoluteExpiry = row.ExpiresAt,
    };

    public async Task RevokeSessionsAsync(Guid linkId, CancellationToken token)
    {
        var sessions = db.AuditShareSessions.Where(s => s.LinkId == linkId);
        var ids = await sessions.Select(s => s.Id).ToArrayAsync(token);
        await sessions.ExecuteDeleteAsync(token);
        foreach (var id in ids) await cache.DeleteAsync(id);
    }

    public void Record(Guid link, HttpContext context, string action, string outcome, Guid? session = null, Guid? entry = null,
        Guid? actor = null, string? targetAddress = null)
    {
        context.Items[AuditJournalCapture.Link] = link;
        context.Items[AuditJournalCapture.Operation] = action;
        context.Items[AuditJournalCapture.Resource] = entry;
        db.AuditShareEvents.Add(new AuditShareEvent
        {
            LinkId = link, SessionId = session, EntryId = entry, ActorId = actor, Action = action, Outcome = outcome,
            Address = AuditSharePolicy.Address(context), UserAgent = AuditCapture.Clean(context.Request.Headers.UserAgent, 300),
            TargetAddress = targetAddress,
            CreatedAt = DateTime.UtcNow,
        });
    }

    public async Task RecordAsync(Guid link, HttpContext context, string action, string outcome, CancellationToken token,
        Guid? session = null, Guid? entry = null)
    {
        Record(link, context, action, outcome, session, entry);
        await db.SaveChangesAsync(token);
    }
}

internal sealed record PublicLease(AuditShareSession Session, byte[] Key) : IDisposable
{
    public AuditShareLink Link => Session.Link;
    public void Dispose() => CryptographicOperations.ZeroMemory(Key);
}
