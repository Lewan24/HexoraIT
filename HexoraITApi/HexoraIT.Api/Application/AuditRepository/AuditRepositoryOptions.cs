namespace HexoraITApi.Application.AuditRepository;

internal sealed class AuditRepositoryOptions
{
    public string? Redis { get; set; }
    public string? SessionKey { get; set; }
    public string? RootPath { get; set; }
    public int IdleMinutes { get; set; } = 15;
    public int MaxMinutes { get; set; } = 60;
    public int KdfIterations { get; set; } = AuditCryptography.DefaultIterations;
    public long MaxFileBytes { get; set; } = 512L * 1024 * 1024;
    public long MaxRepositoryBytes { get; set; } = 10L * 1024 * 1024 * 1024;
    public int MaxItems { get; set; } = 5000;
    public int MaxVersionsPerFile { get; set; } = 100;
    public int ConcurrentTransfers { get; set; } = 4;
    public int ConcurrentExports { get; set; } = 2;
    public int UnlockAttemptsPerWindow { get; set; } = 8;
    public bool AllowPlainZip { get; set; }
}
