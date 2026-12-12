using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using StackExchange.Redis;

namespace HexoraITApi.Application.AuditRepository;

internal sealed record AuditSessionResult(string Token, DateTime ExpiresAt, DateTime AbsoluteExpiry);

internal sealed class AuditKeyLease(AuditUnlockSession session, byte[] key) : IDisposable
{
    public AuditUnlockSession Session { get; } = session;
    public byte[] Key { get; } = key;
    public void Dispose() => CryptographicOperations.ZeroMemory(Key);
}

internal sealed class AuditSessionCache(IOptions<AuditRepositoryOptions> options) : IAsyncDisposable
{
    private readonly Lazy<Task<ConnectionMultiplexer>> connection = new(() =>
    {
        var config = ConfigurationOptions.Parse(options.Value.Redis ??
            throw new InvalidOperationException("Audit session cache is unconfigured."));
        config.AbortOnConnectFail = false;
        return ConnectionMultiplexer.ConnectAsync(config);
    });

    public bool Configured => ConfigurationIssue is null;

    public string? ConfigurationIssue
    {
        get
        {
            if (string.IsNullOrWhiteSpace(options.Value.Redis)) return "redis-missing";
            var key = options.Value.SessionKey;
            if (string.IsNullOrWhiteSpace(key)) return "session-key-missing";
            if (key.Length != 44) return "session-key-invalid";
            Span<byte> decoded = stackalloc byte[32];
            var valid = Convert.TryFromBase64String(key, decoded, out var size) && size == 32;
            CryptographicOperations.ZeroMemory(decoded);
            return valid ? null : "session-key-invalid";
        }
    }

    public async Task<string> AvailabilityAsync(CancellationToken token)
    {
        if (!Configured) return "configuration-required";
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromSeconds(3));
            var redis = await connection.Value.WaitAsync(timeout.Token);
            await redis.GetDatabase().PingAsync().WaitAsync(timeout.Token);
            return "ready";
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            return "session-store-unavailable";
        }
        catch (RedisException) { return "session-store-unavailable"; }
        catch (ArgumentException) { return "configuration-required"; }
    }

    public async Task StoreAsync(AuditUnlockSession row, byte[] key)
    {
        var wrappingKey = Convert.FromBase64String(options.Value.SessionKey!);
        try
        {
            var protectedKey = AuditCryptography.Protect(wrappingKey, key,
                AuditCryptography.Context(4, row.AuditId, row.Id, row.Generation));
            var db = (await connection.Value).GetDatabase();
            await db.StringSetAsync(CacheKey(row.Id), protectedKey, row.ExpiresAt - DateTime.UtcNow);
        }
        finally { CryptographicOperations.ZeroMemory(wrappingKey); }
    }

    public async Task<byte[]?> LoadAsync(AuditUnlockSession row)
    {
        var db = (await connection.Value).GetDatabase();
        var value = (byte[]?)await db.StringGetAsync(CacheKey(row.Id));
        if (value is null) return null;
        var wrappingKey = Convert.FromBase64String(options.Value.SessionKey!);
        try
        {
            return AuditCryptography.Unprotect(wrappingKey, value,
                AuditCryptography.Context(4, row.AuditId, row.Id, row.Generation));
        }
        catch (CryptographicException) { return null; }
        finally { CryptographicOperations.ZeroMemory(wrappingKey); }
    }

    public async Task DeleteAsync(Guid id)
    {
        if (!Configured) return;
        try { await (await connection.Value).GetDatabase().KeyDeleteAsync(CacheKey(id)); }
        catch (RedisException) { /* PostgreSQL already invalidated the session; cache entries expire independently. */ }
    }

    public async Task ExtendExpiryAsync(Guid id, DateTime expires)
    {
        var redis = (await connection.Value).GetDatabase();
        await redis.KeyExpireAsync(CacheKey(id), expires, ExpireWhen.GreaterThanCurrentExpiry);
    }

    public async Task<bool> PermitUnlockAsync(Guid auditId, Guid userId)
    {
        const string increment = """
            local count = redis.call('INCR', KEYS[1])
            if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
            return count
            """;
        var db = (await connection.Value).GetDatabase();
        var user = (long)await db.ScriptEvaluateAsync(increment, [$"hexora:audit:attempt:{auditId:N}:{userId:N}"], [900000]);
        if (user > Math.Clamp(options.Value.UnlockAttemptsPerWindow, 3, 30)) return false;
        var global = (long)await db.ScriptEvaluateAsync(increment, ["hexora:audit:attempt:global"], [60000]);
        return global <= 90;
    }

    private static string CacheKey(Guid id) => $"hexora:audit:session:{id:N}";

    public async ValueTask DisposeAsync()
    {
        if (!connection.IsValueCreated) return;
        try { await (await connection.Value).DisposeAsync(); }
        catch (RedisException) { }
    }
}

internal sealed class AuditSessions(AppDbContext db, AuditSessionCache cache, IOptions<AuditRepositoryOptions> configuration)
{
    private readonly AuditRepositoryOptions options = configuration.Value;

    public static bool TryLogin(HttpContext context, out Guid login) =>
        Guid.TryParse(context.User.FindFirst(JwtRegisteredClaimNames.Jti)?.Value, out login);

    public async Task<AuditSessionResult> OpenAsync(Guid auditId, Guid user, Guid login, Guid generation,
        byte[] key, bool canWrite, CancellationToken token)
    {
        var now = DateTime.UtcNow;
        var secret = NewToken();
        var absolute = now.AddMinutes(Math.Clamp(options.MaxMinutes, 1, 120));
        var entry = new AuditUnlockSession
        {
            Id = Guid.NewGuid(), AuditId = auditId, UserId = user, LoginId = login, Generation = generation,
            CanWrite = canWrite,
            TokenHash = secret.Hash, CreatedAt = now, LastUsedAt = now, AbsoluteExpiry = absolute,
            ExpiresAt = NextExpiry(now, absolute),
        };
        await cache.StoreAsync(entry, key);
        db.AuditUnlockSessions.Add(entry);
        try { await db.SaveChangesAsync(token); }
        catch { await cache.DeleteAsync(entry.Id); throw; }
        return new(secret.Token, entry.ExpiresAt, absolute);
    }

    public async Task<AuditKeyLease?> ReadAsync(Guid auditId, Guid user, HttpContext context, CancellationToken token, bool requireWrite = false)
    {
        if (!cache.Configured || !TryLogin(context, out var login) ||
            !TryTokenHash(context.Request.Headers["X-Audit-Session"].ToString(), out var hash)) return null;

        var now = DateTime.UtcNow;
        var row = await db.AuditUnlockSessions.AsNoTracking().SingleOrDefaultAsync(s =>
            s.AuditId == auditId && s.UserId == user && s.LoginId == login && s.TokenHash == hash &&
            (!requireWrite || s.CanWrite) &&
            s.ExpiresAt > now && s.AbsoluteExpiry > now && db.AuditKeys.Any(a => a.AuditId == auditId && a.Generation == s.Generation) &&
            !db.AuditRevokedLogins.Any(r => r.Id == login), token);
        if (row is null) return null;
        var key = await cache.LoadAsync(row);
        if (key is null) return null;
        return new(row, key);
    }

    public async Task<AuditSessionResult?> ExtendAsync(AuditUnlockSession row, CancellationToken token)
    {
        var secret = NewToken();
        var now = DateTime.UtcNow;
        var next = NextExpiry(now, row.AbsoluteExpiry);
        var changed = await db.AuditUnlockSessions.Where(s => s.Id == row.Id && s.TokenHash == row.TokenHash &&
            s.ExpiresAt > now && s.AbsoluteExpiry > now && !db.AuditRevokedLogins.Any(r => r.Id == s.LoginId))
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.TokenHash, secret.Hash)
                .SetProperty(s => s.LastUsedAt, now).SetProperty(s => s.ExpiresAt, next), token);
        if (changed != 1) return null;
        await cache.ExtendExpiryAsync(row.Id, next);
        return new(secret.Token, next, row.AbsoluteExpiry);
    }

    public async Task TouchAsync(AuditUnlockSession row, CancellationToken token)
    {
        var now = DateTime.UtcNow;
        var next = NextExpiry(now, row.AbsoluteExpiry);
        var changed = await db.AuditUnlockSessions.Where(s => s.Id == row.Id && s.TokenHash == row.TokenHash && s.ExpiresAt > now && s.ExpiresAt < next)
            .ExecuteUpdateAsync(set => set.SetProperty(s => s.LastUsedAt, now).SetProperty(s => s.ExpiresAt, next), token);
        if (changed == 1) await cache.ExtendExpiryAsync(row.Id, next);
    }

    public async Task LockAsync(Guid auditId, Guid user, Guid login, CancellationToken token)
    {
        var query = db.AuditUnlockSessions.Where(s => s.AuditId == auditId && s.UserId == user && s.LoginId == login);
        var ids = await query.Select(s => s.Id).ToListAsync(token);
        await query.ExecuteDeleteAsync(token);
        foreach (var id in ids) await cache.DeleteAsync(id);
    }

    private DateTime NextExpiry(DateTime now, DateTime absolute) =>
        new(Math.Min(now.AddMinutes(Math.Clamp(options.IdleMinutes, 1, 60)).Ticks, absolute.Ticks), DateTimeKind.Utc);

    internal static (string Token, byte[] Hash) NewToken()
    {
        var raw = RandomNumberGenerator.GetBytes(32);
        try { return (WebEncoders.Base64UrlEncode(raw), SHA256.HashData(raw)); }
        finally { CryptographicOperations.ZeroMemory(raw); }
    }

    internal static bool TryTokenHash(string token, out byte[] hash)
    {
        hash = [];
        if (token.Length != 43) return false;
        byte[] buffer;
        try { buffer = WebEncoders.Base64UrlDecode(token); }
        catch (FormatException) { return false; }
        try
        {
            if (buffer.Length != 32 || !string.Equals(WebEncoders.Base64UrlEncode(buffer), token, StringComparison.Ordinal)) return false;
            hash = SHA256.HashData(buffer);
            return true;
        }
        finally { CryptographicOperations.ZeroMemory(buffer); }
    }
}
