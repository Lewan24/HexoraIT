namespace HexoraITApi.Domain.Entities;

public class OrganizationRole
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Organization Organization { get; set; } = null!;
    public string Name { get; set; } = "";
    public List<RolePermission> Permissions { get; set; } = [];
}

public class RolePermission
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RoleId { get; set; }
    public OrganizationRole Role { get; set; } = null!;
    public string Resource { get; set; } = "";
    // Guid.Empty is the module default; individual rules override it.
    public Guid ResourceId { get; set; }
    public bool CanRead { get; set; }
    public bool CanWrite { get; set; }
}

public static class OrganizationResources
{
    public static readonly string[] All =
    [
        "dashboard", "assets", "inventory", "passwords", "networks", "licenses", "contacts",
        "contracts", "plans", "incidents", "knowledge", "tasks", "projects",
        "groups", "warranty", "diagram", "files", "settings", "data-transfer", "operations", "audit-history",
        "audit-lifecycle", "audit-files", "audit-download", "audit-export", "audit-export-plain", "audit-security",
        "audit-sharing", "audit-blocks", "audit-statistics", "audit-activity"
    ];

    public static bool RequiresAdministrator(string resource) => resource is "data-transfer" or "audit-export-plain";

    public static string ForEntity(Type type) => type.Name switch
    {
        nameof(InventoryEntry) => "inventory",
        nameof(Asset) or nameof(AssetLocation) => "assets",
        nameof(OperationRecord) => "operations",
        nameof(PasswordEntry) => "passwords",
        nameof(Subnet) => "networks",
        nameof(License) => "licenses",
        nameof(Contact) => "contacts",
        nameof(Contract) => "contracts",
        nameof(Plan) => "plans",
        nameof(Incident) => "incidents",
        nameof(KnowledgeArticle) => "knowledge",
        nameof(WorkTask) => "tasks",
        nameof(Project) => "projects",
        nameof(Group) => "groups",
        nameof(WarrantyItem) => "warranty",
        nameof(FileFolder) or nameof(StoredFile) => "files",
        _ => throw new InvalidOperationException($"No permission resource for {type.Name}.")
    };
}
