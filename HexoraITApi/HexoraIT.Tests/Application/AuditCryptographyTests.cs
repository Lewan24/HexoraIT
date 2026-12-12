using System.Security.Cryptography;
using FluentAssertions;
using HexoraITApi.Application.AuditRepository;
using System.Text;

namespace HexoraIT.Tests.Application;

public sealed class AuditCryptographyTests
{
    [Fact]
    public async Task ContainerCreatedByIndependentNodeCryptoImplementationCanBeRead()
    {
        // Generated with Node.js crypto AES-256-GCM and PBKDF2, using the documented byte layout.
        const string fixture =
            "SFhBVUVYUFQBAAknwAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4fEjRWeBI0VniQq83vEjRWeIdlQyGHZUMhCf7cuodlQyEAAAAAAAAANwECAwQFBgcICQoLDG+0qVaOOQ7osPQBEyNRgTEFnJh18jSw47Bg+NB6G1+BXDgQIM/4C1TB/bytTOy7SEhYQVVESVQAARI0VngSNFZ4kKvN7xI0VniHZUMhh2VDIQn+3LqHZUMhERITFBUWFxgAEAAAAAAAAAAAADcAAAA3AaYxzPmBtekp0miuNtU6ZQt2VTiqDEviNFDFESEwGdgQpmvNxi+5nrl9t2zo16SufNOPNmIWtyK/P1lZfvX3OlPSr0fkxPcB";
        await using var container = new MemoryStream(Convert.FromBase64String(fixture));
        using var header = await AuditExportContainer.ReadHeaderAsync(container, "independent fixture passphrase 87", 1024, default);
        await using var result = new MemoryStream();
        await AuditCryptography.DecryptAsync(container, result, header.Key, header.Version, header.KeyId, header.Size, default);
        Encoding.UTF8.GetString(result.ToArray()).Should().Be("Independent Node.js AES-GCM fixture for an audit file.\n");
    }

    [Fact]
    public async Task LargeObjectUsesBoundedReadsAndOnlyCiphertextIsWrittenToDisk()
    {
        const long size = 96L * 1024 * 1024 + 19;
        var path = Path.GetTempFileName();
        await using var target = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None, 65536,
            FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        await using var input = new BoundedInput(size);
        var key = RandomNumberGenerator.GetBytes(32);
        var version = Guid.NewGuid();
        var keyId = Guid.NewGuid();
        var hash = await AuditCryptography.EncryptAsync(input, target, key, version, keyId, size, default);
        input.MaxRead.Should().Be(1024 * 1024);
        target.Position = 0;
        (await AuditCryptography.DecryptAsync(target, Stream.Null, key, version, keyId, size, default)).Should().Equal(hash);
    }

    [Fact]
    public async Task PortableContainerRoundTripsWithThePasswordAndRejectsTamperedHeader()
    {
        var plain = RandomNumberGenerator.GetBytes(2 * 1048576 + 17);
        const string password = "test export password of sufficient length";
        await using var container = new MemoryStream();
        await AuditExportContainer.WriteAsync(container, password, 600_000, plain.Length,
            (stream, token) => stream.WriteAsync(plain, token).AsTask(), default);
        container.Position = 0;
        using var header = await AuditExportContainer.ReadHeaderAsync(container, password, plain.Length, default);
        await using var restored = new MemoryStream();
        await AuditCryptography.DecryptAsync(container, restored, header.Key, header.Version, header.KeyId, header.Size, default);
        restored.ToArray().Should().Equal(plain);

        container.Position = 0;
        await Assert.ThrowsAnyAsync<CryptographicException>(() =>
            AuditExportContainer.ReadHeaderAsync(container, "a different password", plain.Length, default));
        var changed = container.ToArray();
        changed[45] ^= 0x80;
        await Assert.ThrowsAnyAsync<CryptographicException>(() =>
            AuditExportContainer.ReadHeaderAsync(new MemoryStream(changed), password, plain.Length, default));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(1048576)]
    [InlineData(2097287)]
    public async Task RoundTripAuthenticatesEveryChunkAndReturnsPlaintextHash(int length)
    {
        var key = RandomNumberGenerator.GetBytes(32);
        var version = Guid.NewGuid();
        var keyId = Guid.NewGuid();
        var plaintext = RandomNumberGenerator.GetBytes(length);
        await using var encrypted = new MemoryStream();
        var hash = await AuditCryptography.EncryptAsync(new MemoryStream(plaintext), encrypted, key, version, keyId, length, default);
        hash.Should().Equal(SHA256.HashData(plaintext));
        encrypted.Position = 0;
        await using var restored = new MemoryStream();
        (await AuditCryptography.DecryptAsync(encrypted, restored, key, version, keyId, length, default)).Should().Equal(hash);
        restored.ToArray().Should().Equal(plaintext);

        await using var second = new MemoryStream();
        await AuditCryptography.EncryptAsync(new MemoryStream(plaintext), second, key, version, keyId, length, default);
        second.ToArray().AsSpan(41, 8).SequenceEqual(encrypted.ToArray().AsSpan(41, 8)).Should().BeFalse();
    }

    [Fact]
    public async Task WrongKeyModificationReorderingAndTrimmingFail()
    {
        const int length = 2 * 1048576;
        const int headerSize = 61;
        const int recordSize = 1048576 + 21;
        var version = Guid.NewGuid();
        var keyId = Guid.NewGuid();
        var key = RandomNumberGenerator.GetBytes(32);
        await using var encrypted = new MemoryStream();
        await AuditCryptography.EncryptAsync(new MemoryStream(RandomNumberGenerator.GetBytes(length)), encrypted, key, version, keyId, length, default);
        var bytes = encrypted.ToArray();

        async Task Read(byte[] input, byte[]? decryptionKey = null) =>
            await AuditCryptography.DecryptAsync(new MemoryStream(input), Stream.Null, decryptionKey ?? key, version, keyId, length, default);
        await Assert.ThrowsAnyAsync<CryptographicException>(() => Read(bytes, RandomNumberGenerator.GetBytes(32)));
        await Assert.ThrowsAsync<EndOfStreamException>(() => Read(bytes[..^1]));
        await Assert.ThrowsAsync<InvalidDataException>(() => Read([.. bytes, 0x00]));

        var altered = bytes.ToArray();
        altered[headerSize + recordSize + 21] ^= 0x80;
        await Assert.ThrowsAnyAsync<CryptographicException>(() => Read(altered));

        var reordered = bytes.ToArray();
        Array.Copy(bytes, headerSize + recordSize + 5, reordered, headerSize + 5, recordSize - 5);
        Array.Copy(bytes, headerSize + 5, reordered, headerSize + recordSize + 5, recordSize - 5);
        await Assert.ThrowsAnyAsync<CryptographicException>(() => Read(reordered));
    }

    [Fact]
    public void WrappedMasterKeyDependsOnPasswordSaltAndAuditContext()
    {
        var secret = "sample audit passphrase for a test";
        var salt = RandomNumberGenerator.GetBytes(32);
        var key = AuditCryptography.DeriveKey(secret, salt, 600_000);
        var data = RandomNumberGenerator.GetBytes(32);
        var audit = Guid.NewGuid();
        var id = Guid.NewGuid();
        var context = AuditCryptography.Context(1, audit, audit, id);
        var wrapped = AuditCryptography.Protect(key, data, context);
        var wrongKey = AuditCryptography.DeriveKey("a different test passphrase", salt, 600_000);
        Assert.ThrowsAny<CryptographicException>(() => AuditCryptography.Unprotect(wrongKey, wrapped, context));
        Assert.ThrowsAny<CryptographicException>(() => AuditCryptography.Unprotect(key, wrapped, AuditCryptography.Context(1, audit, Guid.NewGuid(), id)));
        AuditCryptography.Unprotect(key, wrapped, context).Should().Equal(data);
    }

    private sealed class BoundedInput(long remaining) : Stream
    {
        public int MaxRead { get; private set; }
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            cancellationToken.ThrowIfCancellationRequested();
            MaxRead = Math.Max(MaxRead, buffer.Length);
            if (buffer.Length > 1024 * 1024) throw new InvalidOperationException("Requested an unbounded plaintext read.");
            var read = (int)Math.Min(remaining, buffer.Length);
            buffer.Span[..read].Fill(0x5C);
            remaining -= read;
            return ValueTask.FromResult(read);
        }
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override void Flush() => throw new NotSupportedException();
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
