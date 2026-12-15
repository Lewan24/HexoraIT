using HexoraITApi.Domain.Dtos;

namespace HexoraITApi.Application.Documentation;

public sealed record DocumentationField(string Label, string Value, bool Translate = false);
public sealed record DocumentationText(string Label, string Content);
public sealed record DocumentationAddress(string Ip, string Label, string Status, string Notes, string Details);
public sealed record DocumentationRecord(Guid Id, string Title, List<DocumentationField> Fields, List<DocumentationText> Texts,
    int? SortIndex = null, IReadOnlyList<DocumentationAddress>? Addresses = null);
public sealed record DocumentationSection(string Key, List<DocumentationRecord> Records);
public sealed record DocumentationSnapshot(string OrganizationName, string Description, string PreparedBy, DateTime GeneratedAt,
    DocumentationRequestDto Options, List<DocumentationSection> Sections);
public sealed record DocumentationPdf(byte[] Content, string FileName);

public static class DocumentationCatalog
{
    public static readonly string[] Sections = ["assets", "locations", "inventory", "stocktakes", "services", "networks", "passwords", "licenses", "contacts", "contracts",
        "knowledge", "warranty", "files", "diagram", "groups", "projects", "plans", "incidents", "tasks", "private-notes", "operations"];
    public static readonly string[] Defaults = ["assets", "locations", "inventory", "services", "networks", "licenses", "contacts", "contracts", "knowledge", "warranty", "files", "diagram", "operations"];
    public const int MaxRecords = 5000;
    public const int MaxCharacters = 2_000_000;
}

internal sealed class DocumentationTooLargeException : Exception;
