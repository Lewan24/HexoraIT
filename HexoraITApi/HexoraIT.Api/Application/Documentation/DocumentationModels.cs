using HexoraITApi.Domain.Dtos;

namespace HexoraITApi.Application.Documentation;

public sealed record DocumentationField(string Label, string Value, bool Translate = false);
public sealed record DocumentationText(string Label, string Content);
public sealed record DocumentationAddress(string Ip, string Label, string Status, string Notes, string Details);
public sealed record DocumentationRecord(Guid Id, string Title, List<DocumentationField> Fields, List<DocumentationText> Texts,
    int? SortIndex = null, IReadOnlyList<DocumentationAddress>? Addresses = null,
    string? Location = null, DocumentationRack? Rack = null, List<PortNote>? PortNotes = null);
public sealed record PortNote(string Device, int Number, string Description);
public sealed record RackFace(Guid Device, Guid? Panel, string Name, string Type, string? Ip, int First, int Height,
    int Ports, int? Columns, int? Group, bool Organizer = false);
public sealed record RackJack(Guid Device, Guid? Panel, int Port);
public sealed record RackWire(RackJack From, RackJack To, int Color, Guid? Guide, string FromLabel, string ToLabel, string? Via);
public sealed record DocumentationRack(int Units, string? Set, int? Position, List<RackFace> Faces, List<RackWire> Wires)
{
    public long Size => Units * 12L + Faces.Sum(f => f.Name.Length + (f.Ip?.Length ?? 0) + f.Ports * 12L) +
        Wires.Sum(w => 60L + w.FromLabel.Length + w.ToLabel.Length + (w.Via?.Length ?? 0));
}
public sealed record DocumentationSection(string Key, List<DocumentationRecord> Records);
public sealed record DocumentationSnapshot(string OrganizationName, string Description, string PreparedBy, DateTime GeneratedAt,
    DocumentationRequestDto Options, List<DocumentationSection> Sections);
public sealed record DocumentationPdf(byte[] Content, string FileName);

public static class DocumentationCatalog
{
    public static readonly string[] Sections = ["assets", "locations", "inventory", "stocktakes", "services", "networks", "passwords", "licenses", "contacts", "contracts",
        "knowledge", "warranty", "files", "groups", "projects", "plans", "incidents", "tasks", "private-notes", "operations"];
    public static readonly string[] Defaults = ["assets", "locations", "inventory", "services", "networks", "licenses", "contacts", "contracts", "knowledge", "warranty", "files", "operations"];
    public const int MaxRecords = 5000;
    public const int MaxCharacters = 2_000_000;
}

internal sealed class DocumentationTooLargeException : Exception;
