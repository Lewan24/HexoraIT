using System.Buffers.Binary;
using System.IO.Pipelines;
using System.Security.Cryptography;

namespace HexoraITApi.Application.AuditRepository;

internal static class AuditExportContainer
{
    private const int PrefixLength = 85;
    private const int HeaderLength = 145;
    private static ReadOnlySpan<byte> Magic => "HXAUEXPT"u8;

    public static async Task WriteAsync(Stream output, string password, int iterations, long size,
        Func<Stream, CancellationToken, Task> plaintext, CancellationToken token)
    {
        var header = new byte[HeaderLength];
        Magic.CopyTo(header);
        header[8] = 1;
        BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(9), iterations);
        RandomNumberGenerator.Fill(header.AsSpan(13, AuditCryptography.SaltSize));
        var version = Guid.NewGuid();
        var keyId = Guid.NewGuid();
        version.TryWriteBytes(header.AsSpan(45), bigEndian: true, out _);
        keyId.TryWriteBytes(header.AsSpan(61), bigEndian: true, out _);
        BinaryPrimitives.WriteInt64BigEndian(header.AsSpan(77), size);
        var key = RandomNumberGenerator.GetBytes(AuditCryptography.KeySize);
        try
        {
            var passwordKey = AuditCryptography.DeriveKey(password, header.AsSpan(13, AuditCryptography.SaltSize), iterations);
            try { AuditCryptography.Protect(passwordKey, key, header.AsSpan(0, PrefixLength)).CopyTo(header, PrefixLength); }
            finally { CryptographicOperations.ZeroMemory(passwordKey); }
            await output.WriteAsync(header, token);
            await TransferAsync(plaintext, (input, abort) =>
                AuditCryptography.EncryptAsync(input, output, key, version, keyId, size, abort), token);
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    public static async Task<AuditImportHeader> ReadHeaderAsync(Stream input, string password, long maxSize, CancellationToken token)
    {
        var header = new byte[HeaderLength];
        await input.ReadExactlyAsync(header, token);
        if (!header.AsSpan(0, 8).SequenceEqual(Magic) || header[8] != 1)
            throw new InvalidDataException("Unsupported audit export format.");
        var size = BinaryPrimitives.ReadInt64BigEndian(header.AsSpan(77));
        if (size < 0 || size > maxSize) throw new InvalidDataException("The audit export exceeds the permitted file size.");
        var iterations = BinaryPrimitives.ReadInt32BigEndian(header.AsSpan(9));
        var passwordKey = AuditCryptography.DeriveKey(password, header.AsSpan(13, AuditCryptography.SaltSize), iterations);
        try
        {
            var key = AuditCryptography.Unprotect(passwordKey, header.AsSpan(PrefixLength), header.AsSpan(0, PrefixLength));
            return new(new Guid(header.AsSpan(45, 16), bigEndian: true), new Guid(header.AsSpan(61, 16), bigEndian: true), size, key);
        }
        finally { CryptographicOperations.ZeroMemory(passwordKey); }
    }

    internal static async Task<T> TransferAsync<T>(Func<Stream, CancellationToken, Task> producer,
        Func<Stream, CancellationToken, Task<T>> consumer, CancellationToken token)
    {
        var pipe = new Pipe();
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(token);
        var upstream = PumpAsync();
        try
        {
            using var stream = pipe.Reader.AsStream(leaveOpen: true);
            var result = await consumer(stream, linked.Token);
            await upstream;
            return result;
        }
        finally
        {
            linked.Cancel();
            await pipe.Reader.CompleteAsync();
            try { await upstream; }
            catch { /* Upstream failure is also propagated to the pipe reader. */ }
        }

        async Task PumpAsync()
        {
            try
            {
                using var output = pipe.Writer.AsStream(leaveOpen: true);
                await producer(output, linked.Token);
                await pipe.Writer.CompleteAsync();
            }
            catch (Exception error)
            {
                await pipe.Writer.CompleteAsync(error);
                throw;
            }
        }
    }

    internal sealed record AuditImportHeader(Guid Version, Guid KeyId, long Size, byte[] Key) : IDisposable
    {
        public void Dispose() => CryptographicOperations.ZeroMemory(Key);
    }
}
