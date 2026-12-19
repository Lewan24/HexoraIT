using Group = HexoraITApi.Domain.Entities.Group;
using System.Text.RegularExpressions;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Infrastructure;

internal static class Discussions
{
    internal record Target(string Name, string Text, Guid? Reporter = null, bool Draft = false);
    internal class Reader
    {
        public Guid Id { get; init; }
        public string DisplayName { get; init; } = "";
        public string? Email { get; init; }
        public bool Client { get; init; }
        public string Handle => Regex.Replace(DisplayName.Trim(), @"[^\p{L}\p{N}_-]+", ".").Trim('.') switch
        {
            "" => $"user#{Id.ToString("N")[..8]}",
            var name => $"{name}#{Id.ToString("N")[..8]}"
        };
    }

    // Only metadata for authorization and the shared description are projected.
    // A reporter can read their own ticket even without board permissions.
    internal static async Task<Target?> Find(AppDbContext db, Guid org, string resource, Guid id, CancellationToken ct)
    {
        IQueryable<T> Row<T>() where T : BaseEntity => db.Set<T>().IgnoreQueryFilters().AsNoTracking()
            .Where(x => x.OrganizationId == org && x.Id == id);
        IQueryable<Target>? query = resource switch
        {
            "tasks" => Row<WorkTask>().Select(x => new Target(x.Title, x.Description, x.CreatedByUserId, false)),
            "incidents" => Row<Incident>().Select(x => new Target(x.Title, x.Description, x.CreatedByUserId, false)),
            "assets" => Row<Asset>().Select(x => new Target(x.Name, x.Notes, null, false)),
            "projects" => Row<Project>().Select(x => new Target(x.Name, x.Description, null, false)),
            "inventory" => Row<InventoryEntry>().Select(x => new Target(x.Name, "", null, false)),
            "networks" => Row<Subnet>().Select(x => new Target(x.Name, x.Description, null, false)),
            "licenses" => Row<License>().Select(x => new Target(x.Name, x.Notes, null, false)),
            "contacts" => Row<Contact>().Select(x => new Target(x.Name, x.Description, null, false)),
            "contracts" => Row<Contract>().Select(x => new Target(x.Name, x.Notes, null, false)),
            "plans" => Row<Plan>().Select(x => new Target(x.Title, x.Description, null, false)),
            "groups" => Row<Group>().Select(x => new Target(x.Name, x.Purpose + "\n" + x.Description, null, false)),
            "warranty" => Row<WarrantyItem>().Select(x => new Target(x.Name, x.Notes, null, false)),
            "files" => Row<StoredFile>().Select(x => new Target(x.Name, "", null, false)),
            "knowledge" => Row<KnowledgeArticle>().Select(x => new Target(x.Title, x.Content, null, x.State != "published")),
            _ => null
        };
        return query == null ? null : await query.SingleOrDefaultAsync(ct);
    }

    internal static IQueryable<Reader> Readers(AppDbContext db, Guid org, string resource, Guid id, Target target)
    {
        var access = from m in db.UserOrganizations
            where m.OrganizationId == org && !m.Organization.IsArchived && !m.Organization.IsDeleted
                && m.User.IsActive && !m.User.IsBlocked
            let client = m.User.SystemRole == SystemRole.Client
            where client
                ? m.UserId == target.Reporter || db.ClientPermissions.Where(p => p.OrganizationId == org && p.UserId == m.UserId &&
                p.Resource == resource && (p.ResourceId == Guid.Empty || p.ResourceId == id))
                .OrderByDescending(p => p.ResourceId != Guid.Empty).Select(p => p.CanRead && (!target.Draft || p.CanWrite)).FirstOrDefault()
                : m.CustomRoleId == null ? !target.Draft || m.Role >= OrgRole.Member
                    : db.RolePermissions.Where(p => p.RoleId == m.CustomRoleId && p.Resource == resource &&
                (p.ResourceId == Guid.Empty || p.ResourceId == id)).OrderByDescending(p => p.ResourceId != Guid.Empty).Select(p => p.CanRead && (!target.Draft || p.CanWrite)).FirstOrDefault()
            select new Reader { Id = m.UserId, DisplayName = m.User.DisplayName, Email = m.User.EmailConfirmed ? m.User.Email : null, Client = client };
        return access;
    }

    private static readonly Regex Token = new(@"(?:^|\s)(@[\p{L}\p{N}_.-]+#[0-9a-f]{8})", RegexOptions.NonBacktracking);
    private static IEnumerable<string> Handles(string body) =>
        Token.Matches(body).Select(m => m.Groups[1].Value[1..]);

    internal static void Notify(AppDbContext db, Guid org, string resource, Guid id, Guid actor,
        Guid? comment, IEnumerable<Reader> readers, string body, string previous = "")
    {
        var old = Handles(previous).CountBy(x => x).ToDictionary();
        var added = Handles(body).CountBy(x => x).Where(x => x.Value > old.GetValueOrDefault(x.Key))
            .Select(x => x.Key).ToHashSet();
        foreach (var reader in readers.Where(r => r.Id != actor && added.Contains(r.Handle)))
            db.MentionNotices.Add(new MentionNotice { OrganizationId = org, Resource = resource, RecordId = id,
                ActorId = actor, RecipientId = reader.Id, CommentId = comment });
    }

    internal static async Task Capture(AppDbContext db, Guid actor, CancellationToken ct)
    {
        foreach (var entry in db.ChangeTracker.Entries<BaseEntity>().Where(e => e.State is EntityState.Added
                     or EntityState.Modified or EntityState.Deleted).ToList())
        {
            var item = entry.Entity;
            if (item is not (Asset or WorkTask or Incident or Project or Subnet or License or Contact or Contract
                or Plan or Group or WarrantyItem or KnowledgeArticle or InventoryEntry or StoredFile)) continue;
            var org = item.OrganizationId;
            var resource = OrganizationResources.ForEntity(item.GetType());
            if (entry.State == EntityState.Deleted)
            {
                db.RecordComments.RemoveRange(await db.RecordComments.Where(c => c.OrganizationId == org &&
                    c.Resource == resource && c.RecordId == item.Id).ToListAsync(ct));
                db.MentionNotices.RemoveRange(await db.MentionNotices.Where(n => n.OrganizationId == org &&
                    n.Resource == resource && n.RecordId == item.Id).ToListAsync(ct));
                continue;
            }
            var fields = entry.Properties.Where(p => p.Metadata.Name is "Notes" or "Description" or "Purpose" or "Content")
                .Where(p => entry.State == EntityState.Added || p.IsModified).ToList();
            var body = string.Join("\n", fields.Select(p => p.CurrentValue));
            if (!body.Contains('@') || !Token.IsMatch(body)) continue;
            var previous = entry.State == EntityState.Added ? "" : string.Join("\n", fields.Select(p => p.OriginalValue));
            var target = new Target("", "", item switch { WorkTask t => t.CreatedByUserId, Incident i => i.CreatedByUserId, _ => null },
                item is KnowledgeArticle { State: not "published" });
            var readers = await Readers(db, org, resource, item.Id, target).ToListAsync(ct);
            Notify(db, org, resource, item.Id, actor, null, readers, body, previous);
        }
    }
}
