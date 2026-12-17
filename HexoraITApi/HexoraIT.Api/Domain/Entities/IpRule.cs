using System.ComponentModel.DataAnnotations;

namespace HexoraITApi.Domain.Entities;

public sealed class IpRule
{
    [Key, MaxLength(45)] public required string Address { get; set; }
    public bool Trusted { get; set; }
    public bool Automatic { get; set; }
    public DateTime? Until { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
}
