using System.Buffers;
using System.Buffers.Binary;
using System.Security.Cryptography;

namespace HexoraITApi.Application.AuditRepository;

internal static class AuditCryptography
{
    internal const int KeySize = 32;
    internal const int SaltSize = 32;
    internal const int DefaultIterations = 600_000;
    private const int MaxIterations = 2_000_000;
    private const int NonceSize = 12;
    private const int TagSize = 16;
    private const int PrefixSize = 8;
    private const int ChunkSize = 1024 * 1024;
    private const int HeaderSize = 61;
    private const int RecordHeaderSize = 5;
    private static ReadOnlySpan<byte> Magic => "HXAUDIT\0"u8;

    public static byte[] DeriveKey(string password, ReadOnlySpan<byte> salt, int iterations)
    {
        if (salt.Length != SaltSize || iterations is < DefaultIterations or > MaxIterations)
            throw new CryptographicException("Unsupported key derivation parameters.");
        return Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, KeySize);
    }

    public static byte[] Protect(ReadOnlySpan<byte> key, ReadOnlySpan<byte> data, ReadOnlySpan<byte> context)
    {
        var envelope = new byte[NonceSize + TagSize + data.Length];
        var nonce = envelope.AsSpan(0, NonceSize);
        RandomNumberGenerator.Fill(nonce);
        using var gcm = new AesGcm(key, TagSize);
        gcm.Encrypt(nonce, data, envelope.AsSpan(NonceSize + TagSize), envelope.AsSpan(NonceSize, TagSize), context);
        return envelope;
    }

    public static byte[] Unprotect(ReadOnlySpan<byte> key, ReadOnlySpan<byte> envelope, ReadOnlySpan<byte> context)
    {
        if (envelope.Length < NonceSize + TagSize) throw new CryptographicException("Invalid key or metadata envelope.");
        var plain = new byte[envelope.Length - NonceSize - TagSize];
        using var gcm = new AesGcm(key, TagSize);
        try
        {
            gcm.Decrypt(envelope[..NonceSize], envelope[(NonceSize + TagSize)..], envelope.Slice(NonceSize, TagSize), plain, context);
            return plain;
        }
        catch
        {
            CryptographicOperations.ZeroMemory(plain);
            throw;
        }
    }

    public static byte[] Context(byte purpose, Guid audit, Guid record, Guid keyId)
    {
        var context = new byte[50];
        context[0] = 1;
        context[1] = purpose;
        audit.TryWriteBytes(context.AsSpan(2), bigEndian: true, out _);
        record.TryWriteBytes(context.AsSpan(18), bigEndian: true, out _);
        keyId.TryWriteBytes(context.AsSpan(34), bigEndian: true, out _);
        return context;
    }

    public static Task<byte[]> EncryptAsync(Stream input, Stream output, byte[] key, Guid version, Guid keyId,
        long size, CancellationToken token) => TransformAsync(input, output, key, version, keyId, size, true, token);

    public static Task<byte[]> DecryptAsync(Stream input, Stream output, byte[] key, Guid version, Guid keyId,
        long size, CancellationToken token) => TransformAsync(input, output, key, version, keyId, size, false, token);

    private static async Task<byte[]> TransformAsync(Stream input, Stream output, byte[] key, Guid version, Guid keyId,
        long size, bool encrypt, CancellationToken token)
    {
        if (size < 0 || size > (uint.MaxValue + 1L) * ChunkSize || key.Length != KeySize)
            throw new CryptographicException("Unsupported audit file size or key.");

        var header = new byte[HeaderSize];
        if (encrypt)
        {
            Magic.CopyTo(header);
            header[8] = 1;
            version.TryWriteBytes(header.AsSpan(9), bigEndian: true, out _);
            keyId.TryWriteBytes(header.AsSpan(25), bigEndian: true, out _);
            RandomNumberGenerator.Fill(header.AsSpan(41, PrefixSize));
            BinaryPrimitives.WriteInt32BigEndian(header.AsSpan(49), ChunkSize);
            BinaryPrimitives.WriteInt64BigEndian(header.AsSpan(53), size);
            await output.WriteAsync(header, token);
        }
        else
        {
            await input.ReadExactlyAsync(header, token);
            if (!header.AsSpan(0, 8).SequenceEqual(Magic) || header[8] != 1 ||
                new Guid(header.AsSpan(9, 16), bigEndian: true) != version ||
                new Guid(header.AsSpan(25, 16), bigEndian: true) != keyId ||
                BinaryPrimitives.ReadInt32BigEndian(header.AsSpan(49, 4)) != ChunkSize ||
                BinaryPrimitives.ReadInt64BigEndian(header.AsSpan(53, 8)) != size)
                throw new CryptographicException("Invalid audit file header.");
        }

        using var gcm = new AesGcm(key, TagSize);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var plain = ArrayPool<byte>.Shared.Rent(ChunkSize);
        var cipher = ArrayPool<byte>.Shared.Rent(ChunkSize);
        var nonce = new byte[NonceSize];
        header.AsSpan(41, PrefixSize).CopyTo(nonce);
        var aad = new byte[HeaderSize + sizeof(uint) + RecordHeaderSize];
        header.CopyTo(aad, 0);
        var recordHeader = new byte[RecordHeaderSize];
        var tag = new byte[TagSize];
        try
        {
            var left = size;
            for (uint index = 0; ; index++)
            {
                var length = (int)Math.Min(left, ChunkSize);
                var last = left <= ChunkSize;
                BinaryPrimitives.WriteUInt32BigEndian(nonce.AsSpan(PrefixSize), index);
                BinaryPrimitives.WriteUInt32BigEndian(aad.AsSpan(HeaderSize), index);
                if (encrypt)
                {
                    BinaryPrimitives.WriteInt32BigEndian(recordHeader, length);
                    recordHeader[4] = last ? (byte)1 : (byte)0;
                    recordHeader.CopyTo(aad, HeaderSize + sizeof(uint));
                    await input.ReadExactlyAsync(plain.AsMemory(0, length), token);
                    hash.AppendData(plain.AsSpan(0, length));
                    gcm.Encrypt(nonce, plain.AsSpan(0, length), cipher.AsSpan(0, length), tag, aad);
                    await output.WriteAsync(recordHeader, token);
                    await output.WriteAsync(tag, token);
                    await output.WriteAsync(cipher.AsMemory(0, length), token);
                }
                else
                {
                    await input.ReadExactlyAsync(recordHeader, token);
                    if (BinaryPrimitives.ReadInt32BigEndian(recordHeader) != length || recordHeader[4] != (last ? 1 : 0))
                        throw new CryptographicException("Invalid audit file chunk.");
                    recordHeader.CopyTo(aad, HeaderSize + sizeof(uint));
                    await input.ReadExactlyAsync(tag, token);
                    await input.ReadExactlyAsync(cipher.AsMemory(0, length), token);
                    gcm.Decrypt(nonce, cipher.AsSpan(0, length), tag, plain.AsSpan(0, length), aad);
                    hash.AppendData(plain.AsSpan(0, length));
                    await output.WriteAsync(plain.AsMemory(0, length), token);
                }

                if (last) break;
                left -= length;
            }
            if (await input.ReadAsync(cipher.AsMemory(0, 1), token) != 0)
                throw new InvalidDataException("Unexpected data after the final audit file chunk.");
            return hash.GetHashAndReset();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plain);
            ArrayPool<byte>.Shared.Return(plain);
            ArrayPool<byte>.Shared.Return(cipher);
        }
    }
}
