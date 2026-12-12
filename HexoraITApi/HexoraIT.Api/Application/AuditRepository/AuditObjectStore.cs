using System.Security.Cryptography;
using Microsoft.Extensions.Options;

namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditObjectStore(IOptions<AuditRepositoryOptions> options, IConfiguration config, IWebHostEnvironment host)
{
    private readonly SemaphoreSlim transfers = new(Math.Clamp(options.Value.ConcurrentTransfers, 1, 16));
    private readonly SemaphoreSlim exports = new(Math.Clamp(options.Value.ConcurrentExports, 1, 8));
    private readonly string root = ResolveRoot(options.Value, config, host);

    private static string ResolveRoot(AuditRepositoryOptions options, IConfiguration config, IWebHostEnvironment host)
    {
        var root = Path.GetFullPath(options.RootPath ?? Path.Combine(host.ContentRootPath,
            config["FileStorage:RootPath"] ?? "App_Data/files", "audit-objects"));
        if (host.WebRootPath is { Length: > 0 } webRoot)
        {
            var relative = Path.GetRelativePath(webRoot, root);
            if (!Path.IsPathRooted(relative) && relative != ".." && !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal))
                throw new InvalidOperationException("The audit object store must be outside the web root.");
        }
        return root;
    }

    private string ObjectPath(Guid audit, Guid version) => Path.Combine(root, audit.ToString("N"), version.ToString("N"));
    public bool TryBeginTransfer() => transfers.Wait(0);
    public void EndTransfer() => transfers.Release();
    public bool TryBeginExport() => exports.Wait(0);
    public void EndExport() => exports.Release();
    public Stream Open(Guid audit, Guid version) => new FileStream(ObjectPath(audit, version), FileMode.Open,
        FileAccess.Read, FileShare.Read | FileShare.Delete, 64 * 1024, FileOptions.Asynchronous | FileOptions.SequentialScan);

    public async Task<byte[]> WriteAsync(Guid audit, Guid version, Guid keyId, byte[] key, Stream source, long size,
        CancellationToken token)
    {
        var path = ObjectPath(audit, version);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temporary = path + ".tmp";
        try
        {
            byte[] expected;
            await using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write,
                FileShare.None, 64 * 1024, FileOptions.Asynchronous | FileOptions.SequentialScan))
            {
                expected = await AuditCryptography.EncryptAsync(source, output, key, version, keyId, size, token);
                await output.FlushAsync(token);
                output.Flush(flushToDisk: true);
            }
            await using (var input = File.OpenRead(temporary))
            {
                var actual = await AuditCryptography.DecryptAsync(input, Stream.Null, key, version, keyId, size, token);
                if (!CryptographicOperations.FixedTimeEquals(expected, actual))
                    throw new CryptographicException("Audit object verification failed.");
            }
            token.ThrowIfCancellationRequested();
            File.Move(temporary, path);
            return expected;
        }
        finally { File.Delete(temporary); }
    }

    public void Delete(Guid audit, Guid version) => File.Delete(ObjectPath(audit, version));

    public IEnumerable<(string Path, Guid Version, bool Temporary)> OldCandidates(DateTime before)
    {
        if (!Directory.Exists(root)) yield break;
        foreach (var directory in Directory.EnumerateDirectories(root))
        {
            if (!Guid.TryParseExact(Path.GetFileName(directory), "N", out _) ||
                File.GetAttributes(directory).HasFlag(FileAttributes.ReparsePoint)) continue;
            foreach (var path in Directory.EnumerateFiles(directory))
            {
                var temporary = Path.GetExtension(path) == ".tmp";
                if (Guid.TryParseExact(Path.GetFileNameWithoutExtension(path), "N", out var version) &&
                    File.GetLastWriteTimeUtc(path) < before)
                    yield return (path, version, temporary);
            }
        }
    }
}
