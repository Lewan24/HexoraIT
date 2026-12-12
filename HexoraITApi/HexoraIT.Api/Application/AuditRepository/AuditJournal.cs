using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditJournalOptions
{
    public int ActivityDays { get; set; } = 365;
    public int LinkDetailDays { get; set; } = 90;
    public int LinkStatisticsDays { get; set; } = 365;
}

internal sealed record AuditChainCheck(bool Valid, long Checked, long RetainedThrough, string AnchorHash, string HeadHash);

internal sealed class AuditJournal(AppDbContext db)
{
    private static readonly SemaphoreSlim LocalDbLock = new(1, 1);

    public async Task AppendAsync(Guid auditId, Guid? actor, Guid? resource, Guid? publicLink,
        string operation, string outcome, int statusCode, CancellationToken token)
    {
        await ChangeAsync(auditId, async chain =>
        {
            var now = DateTime.UtcNow;
            var at = new DateTime(now.Ticks - now.Ticks % 10, DateTimeKind.Utc);
            var entry = new AuditActivityEntry
            {
                AuditId = auditId, Sequence = ++chain.LastSequence, At = at, ActorId = actor,
                ResourceId = resource, PublicLinkId = publicLink, Operation = operation, Outcome = outcome,
                StatusCode = statusCode, PreviousHash = chain.LastHash,
            };
            entry.Hash = Hash(entry);
            chain.LastHash = entry.Hash;
            db.AuditActivityEntries.Add(entry);
            await db.SaveChangesAsync(token);
        }, token);
    }

    public async Task<AuditChainCheck> VerifyAsync(Guid auditId, CancellationToken token)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(
            db.Database.IsNpgsql() ? IsolationLevel.RepeatableRead : IsolationLevel.Serializable, token);
        var chain = await db.AuditActivityChains.AsNoTracking().SingleOrDefaultAsync(c => c.AuditId == auditId, token)
            ?? new AuditActivityChain { AuditId = auditId };
        var hash = chain.RetainedHash;
        var sequence = chain.RetainedSequence;
        var valid = true;
        await foreach (var entry in db.AuditActivityEntries.AsNoTracking().Where(e => e.AuditId == auditId)
            .OrderBy(e => e.Sequence).AsAsyncEnumerable().WithCancellation(token))
        {
            if (entry.Sequence != sequence + 1 || !CryptographicOperations.FixedTimeEquals(hash, entry.PreviousHash) ||
                !CryptographicOperations.FixedTimeEquals(Hash(entry), entry.Hash))
            {
                valid = false;
                break;
            }
            sequence = entry.Sequence;
            hash = entry.Hash;
        }
        valid &= sequence == chain.LastSequence && CryptographicOperations.FixedTimeEquals(hash, chain.LastHash);
        await transaction.CommitAsync(token);
        return new(valid, sequence - chain.RetainedSequence, chain.RetainedSequence,
            Convert.ToHexString(chain.RetainedHash), Convert.ToHexString(chain.LastHash));
    }

    public async Task RetainSinceAsync(DateTime before, CancellationToken token)
    {
        var audits = await db.AuditActivityEntries.Where(e => e.At < before).Select(e => e.AuditId).Distinct().Take(100).ToArrayAsync(token);
        foreach (var audit in audits)
        {
            await ChangeAsync(audit, async chain =>
            {
                var entries = db.AuditActivityEntries.Where(e => e.AuditId == audit);
                var firstKept = await entries.Where(e => e.At >= before).OrderBy(e => e.Sequence)
                    .Select(e => (long?)e.Sequence).FirstOrDefaultAsync(token);
                var prefix = firstKept is { } number ? entries.Where(e => e.Sequence < number) : entries;
                var sequence = chain.RetainedSequence;
                var hash = chain.RetainedHash;
                await foreach (var entry in prefix.AsNoTracking().OrderBy(e => e.Sequence).AsAsyncEnumerable().WithCancellation(token))
                {
                    if (entry.Sequence != sequence + 1 || !CryptographicOperations.FixedTimeEquals(hash, entry.PreviousHash) ||
                        !CryptographicOperations.FixedTimeEquals(Hash(entry), entry.Hash))
                        throw new CryptographicException("Audit history failed integrity verification before retention.");
                    sequence = entry.Sequence;
                    hash = entry.Hash;
                }
                if (sequence == chain.RetainedSequence) return;
                chain.RetainedSequence = sequence;
                chain.RetainedHash = hash;
                await db.SaveChangesAsync(token);
                if (db.Database.IsNpgsql())
                    await db.Database.ExecuteSqlRawAsync("SET LOCAL hexorait.audit_retention = 'enabled'", token);
                await prefix.ExecuteDeleteAsync(token);
            }, token);
        }
    }

    private async Task ChangeAsync(Guid auditId, Func<AuditActivityChain, Task> action, CancellationToken token)
    {
        var postgres = db.Database.IsNpgsql();
        if (!postgres) await LocalDbLock.WaitAsync(token);
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            if (postgres)
            {
                var id = auditId.ToString("N");
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({id}, 34196))", token);
            }
            var chain = await db.AuditActivityChains.SingleOrDefaultAsync(c => c.AuditId == auditId, token);
            if (chain is null)
            {
                chain = new() { AuditId = auditId };
                db.AuditActivityChains.Add(chain);
            }
            await action(chain);
            await transaction.CommitAsync(token);
        }
        finally { if (!postgres) LocalDbLock.Release(); }
    }

    internal static byte[] Hash(AuditActivityEntry entry) => SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
    {
        Version = 1, entry.AuditId, entry.Sequence, Timestamp = entry.At.Ticks / 10, entry.ActorId,
        entry.ResourceId, entry.PublicLinkId, entry.Operation, entry.Outcome, entry.StatusCode,
        Previous = Convert.ToHexString(entry.PreviousHash),
    }));
}
