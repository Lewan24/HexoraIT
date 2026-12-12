using System.Security.Cryptography;
using FluentAssertions;
using HexoraITApi.Application.AuditRepository;

namespace HexoraIT.Tests.Application;

public sealed class AuditCryptographyTests
{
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
}
