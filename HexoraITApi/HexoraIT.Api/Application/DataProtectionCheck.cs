using System.Security.Cryptography;
using HexoraITApi.Api.Interfaces;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

internal static class DataProtectionCheck
{
    internal readonly record struct Counts(int Checked, int Unreadable);

    internal static async Task<(Counts Vault, Counts Smtp)> RunAsync(IServiceProvider services)
    {
        var db = services.GetRequiredService<AppDbContext>();
        var vault = services.GetRequiredService<IPasswordCipher>();
        var smtp = services.GetRequiredService<IEmailSecretProtector>();

        // This is an offline operator command, so no HTTP user or organization filter is applied.
        var vaultSecrets = db.Passwords.IgnoreQueryFilters().AsNoTracking()
            .Select(entry => entry.EncryptedPassword);
        var smtpSecrets = db.GlobalEmailSettings.AsNoTracking()
            .Where(settings => settings.EncryptedPassword != null)
            .Select(settings => settings.EncryptedPassword!);

        return (await CheckAsync(vaultSecrets, vault.Decrypt), await CheckAsync(smtpSecrets, smtp.Unprotect));
    }

    private static async Task<Counts> CheckAsync(IQueryable<byte[]> secrets, Func<byte[], string> unprotect)
    {
        var checkedCount = 0;
        var unreadable = 0;
        await foreach (var secret in secrets.AsAsyncEnumerable())
        {
            checkedCount++;
            try
            {
                _ = unprotect(secret);
            }
            catch (CryptographicException)
            {
                unreadable++;
            }
        }

        return new(checkedCount, unreadable);
    }
}
