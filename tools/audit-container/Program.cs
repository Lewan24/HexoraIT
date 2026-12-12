using System.Security.Cryptography;
using System.Text;
using HexoraITApi.Application.AuditRepository;

if (args.Length != 2 || Console.IsInputRedirected)
{
    Console.Error.WriteLine("Usage: AuditContainer <encrypted-container> <new-plaintext-file>");
    Console.Error.WriteLine("Enter the audit password at the interactive prompt.");
    return 2;
}

var password = new StringBuilder();
Console.Error.Write("Audit password: ");
while (true)
{
    var key = Console.ReadKey(intercept: true);
    if (key.Key == ConsoleKey.Enter) break;
    if (key.Key == ConsoleKey.Backspace && password.Length > 0) password.Length--;
    else if (!char.IsControl(key.KeyChar) && password.Length < 1024) password.Append(key.KeyChar);
}
Console.Error.WriteLine();

var destination = Path.GetFullPath(args[1]);
if (File.Exists(destination))
{
    Console.Error.WriteLine("Choose a destination that does not exist.");
    return 2;
}
var partial = Path.Combine(Path.GetDirectoryName(destination)!, $".hxaudit-{Guid.NewGuid():N}.partial");
var created = false;
try
{
    await using var encrypted = File.OpenRead(args[0]);
    using var header = await AuditExportContainer.ReadHeaderAsync(encrypted, password.ToString(), long.MaxValue, default);
    await using (var plain = new FileStream(partial, FileMode.CreateNew, FileAccess.Write, FileShare.None,
        64 * 1024, FileOptions.Asynchronous))
    {
        created = true;
        await AuditCryptography.DecryptAsync(encrypted, plain, header.Key, header.Version, header.KeyId, header.Size, default);
    }
    File.Move(partial, destination);
    created = false;
    return 0;
}
catch (Exception error) when (error is CryptographicException or InvalidDataException or IOException)
{
    Console.Error.WriteLine("Could not verify the container, password or destination.");
    return 1;
}
finally
{
    for (var index = 0; index < password.Length; index++) password[index] = '\0';
    if (created) File.Delete(partial);
}
