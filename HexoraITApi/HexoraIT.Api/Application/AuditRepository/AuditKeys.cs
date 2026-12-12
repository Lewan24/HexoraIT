using System.Security.Cryptography;
using HexoraITApi.Domain.Entities;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditKeys(IOptions<AuditRepositoryOptions> options)
{
    private static readonly SemaphoreSlim Derivations = new(4);
    internal static IDisposable? TryBeginDerivation() => Derivations.Wait(0) ? new DerivationPermit() : null;

    internal static bool ValidPassword(string? password) =>
        password is { Length: >= 16 and <= 1024 } && !string.IsNullOrWhiteSpace(password);

    public AuditKey Create(Guid auditId, string password)
    {
        var row = new AuditKey
        {
            AuditId = auditId, KeyId = Guid.NewGuid(), Generation = Guid.NewGuid(), Revision = Guid.NewGuid(),
        };
        var key = RandomNumberGenerator.GetBytes(AuditCryptography.KeySize);
        try { Wrap(row, password, key); return row; }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    public void Wrap(AuditKey row, string password, byte[] key)
    {
        var salt = RandomNumberGenerator.GetBytes(AuditCryptography.SaltSize);
        var iterations = options.Value.KdfIterations;
        var kek = AuditCryptography.DeriveKey(password, salt, iterations);
        try
        {
            row.WrappedKey = AuditCryptography.Protect(kek, key, Context(row));
            row.Salt = salt;
            row.Iterations = iterations;
        }
        finally { CryptographicOperations.ZeroMemory(kek); }
    }

    public static byte[]? Unlock(AuditKey row, string password)
    {
        var kek = AuditCryptography.DeriveKey(password, row.Salt, row.Iterations);
        try { return AuditCryptography.Unprotect(kek, row.WrappedKey, Context(row)); }
        catch (CryptographicException) { return null; }
        finally { CryptographicOperations.ZeroMemory(kek); }
    }

    private static byte[] Context(AuditKey row) => AuditCryptography.Context(1, row.AuditId, row.AuditId, row.KeyId);

    private sealed class DerivationPermit : IDisposable
    {
        public void Dispose() => Derivations.Release();
    }
}
