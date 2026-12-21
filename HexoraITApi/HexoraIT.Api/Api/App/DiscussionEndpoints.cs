using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

public static class DiscussionEndpoints
{
    public record Input(string Body);

    public static void MapDiscussions(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/discussions/{org:guid}").RequireAuthorization();
        app.MapGet("/api/discussions/inbox", AccountInbox).RequireAuthorization();
        group.MapGet("/inbox", async (Guid org, AppDbContext db, ICurrentUserContext user, CancellationToken ct) =>
            Results.Ok(await Inbox(org, db, user.UserId, ct)));
        group.MapGet("/{resource}/people", async (Guid org, string resource, AppDbContext db,
            ICurrentUserContext user, CancellationToken ct) =>
        {
            if (resource is not ("tasks" or "incidents" or "assets" or "projects" or "networks" or "licenses"
                or "contacts" or "contracts" or "plans" or "groups" or "warranty" or "knowledge")) return Results.NotFound();
            var reporting = resource is "tasks" or "incidents" && await db.UserOrganizations.AnyAsync(m =>
                m.OrganizationId == org && m.UserId == user.UserId && m.User.SystemRole == SystemRole.Client &&
                m.User.IsActive && !m.User.IsBlocked && !m.Organization.IsArchived && !m.Organization.IsDeleted, ct);
            if (!reporting && !await user.HasPermissionAsync(org, resource, true)) return Results.Forbid();
            var people = await Discussions.Readers(db, org, resource, Guid.Empty, new("", "")).ToListAsync(ct);
            return Results.Ok(PublicNames(reporting ? people.Where(p => !p.Client).ToList() : people, user.UserId));
        });
        group.MapPost("/{resource}/counts", Counts);
        var thread = group.MapGroup("/{resource}/{id:guid}");
        thread.MapGet("", async (Guid org, string resource, Guid id, AppDbContext db,
            ICurrentUserContext user, CancellationToken ct) =>
        {
            var target = await Discussions.Find(db, org, resource, id, ct);
            if (target == null) return Results.NotFound();
            var readers = await Discussions.Readers(db, org, resource, id, target).ToListAsync(ct);
            if (!readers.Any(r => r.Id == user.UserId)) return Results.NotFound();
            var unread = await db.MentionNotices.AsNoTracking().Where(n => n.OrganizationId == org &&
                n.Resource == resource && n.RecordId == id && n.RecipientId == user.UserId && !n.Read)
                .Select(n => new { n.Id, n.CommentId }).ToListAsync(ct);
            var comments = await db.RecordComments.Where(c => c.OrganizationId == org && c.Resource == resource && c.RecordId == id)
                .OrderBy(c => c.CreatedAt).Select(c => new
                {
                    c.Id, c.Body, c.CreatedAt,
                    Author = db.Users.Where(u => u.Id == c.AuthorId).Select(u => u.DisplayName).FirstOrDefault(),
                    Likes = c.Reactions.Select(r => db.Users.Where(u => u.Id == r.UserId).Select(u => u.DisplayName).FirstOrDefault()).ToList(),
                    Liked = c.Reactions.Any(r => r.UserId == user.UserId)
                }).ToListAsync(ct);

            return Results.Ok(new { target.Name, target.Text, Unread = unread, People = PublicNames(readers, user.UserId), Comments = comments });
        });
        thread.MapPost("", async (Guid org, string resource, Guid id, Input input, AppDbContext db,
            ICurrentUserContext user, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(input.Body) || input.Body.Length > 4000 || input.Body.Contains('\0'))
                return Results.BadRequest();
            var target = await Discussions.Find(db, org, resource, id, ct);
            if (target == null) return Results.NotFound();
            var readers = await Discussions.Readers(db, org, resource, id, target).ToListAsync(ct);
            if (!readers.Any(r => r.Id == user.UserId)) return Results.NotFound();
            var comment = new RecordComment { OrganizationId = org, Resource = resource, RecordId = id,
                Body = input.Body.Trim(), AuthorId = user.UserId };
            db.RecordComments.Add(comment);
            Discussions.Notify(db, org, resource, id, user.UserId, comment.Id, readers, comment.Body);
            await db.SaveChangesAsync(ct);
            return Results.Ok(comment.Id);
        });
        thread.MapPut("/{comment:guid}/like", async (Guid org, string resource, Guid id, Guid comment,
            bool liked, AppDbContext db, ICurrentUserContext user, CancellationToken ct) =>
        {
            var target = await Discussions.Find(db, org, resource, id, ct);
            if (target == null || !await Discussions.Readers(db, org, resource, id, target).AnyAsync(r => r.Id == user.UserId, ct)
                || !await db.RecordComments.AnyAsync(c => c.Id == comment && c.OrganizationId == org &&
                    c.Resource == resource && c.RecordId == id, ct)) return Results.NotFound();
            var like = await db.CommentReactions.FindAsync([comment, user.UserId], ct);
            if (liked && like == null) db.CommentReactions.Add(new() { RecordCommentId = comment, UserId = user.UserId });
            if (!liked && like != null) db.CommentReactions.Remove(like);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
        thread.MapPut("/read", async (Guid org, string resource, Guid id, Guid[] ids, AppDbContext db,
            ICurrentUserContext user, CancellationToken ct) =>
        {
            var target = await Discussions.Find(db, org, resource, id, ct);
            if (target == null || !await Discussions.Readers(db, org, resource, id, target)
                    .AnyAsync(r => r.Id == user.UserId, ct)) return Results.NotFound();
            var notices = await db.MentionNotices.Where(n => n.RecipientId == user.UserId && n.OrganizationId == org &&
                n.Resource == resource && n.RecordId == id && ids.Contains(n.Id)).ToListAsync(ct);
            foreach (var n in notices) n.Read = true;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    private static async Task<IResult> Counts(Guid org, string resource, Guid[] ids, AppDbContext db,
        ICurrentUserContext user, CancellationToken ct)
    {
        if (ids.Length is 0 or > 200) return Results.BadRequest();
        var member = await db.UserOrganizations.Where(m => m.OrganizationId == org && m.UserId == user.UserId &&
                m.User.IsActive && !m.User.IsBlocked && !m.Organization.IsArchived && !m.Organization.IsDeleted)
            .Select(m => new { Client = m.User.SystemRole == SystemRole.Client }).FirstOrDefaultAsync(ct);
        if (member == null) return Results.NotFound();

        // Apply the same record and publication filters as the lists, including per-item overrides.
        IQueryable<Guid> Visible<T>() where T : BaseEntity => db.Set<T>()
            .Where(x => x.OrganizationId == org && ids.Contains(x.Id)).Select(x => x.Id);
        var visible = resource switch
        {
            "tasks" => Visible<WorkTask>(),
            "incidents" => Visible<Incident>(),
            "assets" => Visible<Asset>(),
            "projects" => Visible<Project>(),
            "inventory" => Visible<InventoryEntry>(),
            "networks" => Visible<Subnet>(),
            "licenses" => Visible<License>(),
            "contacts" => Visible<Contact>(),
            "contracts" => Visible<Contract>(),
            "plans" => Visible<Plan>(),
            "groups" => Visible<HexoraITApi.Domain.Entities.Group>(),
            "warranty" => Visible<WarrantyItem>(),
            "files" => Visible<StoredFile>(),
            "knowledge" => Visible<KnowledgeArticle>(),
            _ => null
        };
        if (visible == null) return Results.NotFound();
        var allowed = await visible.ToListAsync(ct);
        // Clients can also read their own reports without board access.
        if (member.Client && resource == "tasks")
            allowed.AddRange(await db.Tasks.IgnoreQueryFilters().Where(t => t.OrganizationId == org &&
                t.CreatedByUserId == user.UserId && ids.Contains(t.Id)).Select(t => t.Id).ToListAsync(ct));
        if (member.Client && resource == "incidents")
            allowed.AddRange(await db.Incidents.IgnoreQueryFilters().Where(t => t.OrganizationId == org &&
                t.CreatedByUserId == user.UserId && ids.Contains(t.Id)).Select(t => t.Id).ToListAsync(ct));

        return Results.Ok(await db.RecordComments.Where(c => c.OrganizationId == org && c.Resource == resource &&
                allowed.Contains(c.RecordId)).GroupBy(c => c.RecordId)
            .Select(g => new { Id = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Id, x => x.Count, ct));
    }

    private static object PublicNames(List<Discussions.Reader> readers, Guid actor) =>
        readers.Where(r => r.Id != actor).OrderBy(r => r.DisplayName).Select(r => new { r.DisplayName, r.Handle, r.Client });


    private static async Task<IResult> AccountInbox(AppDbContext db, ICurrentUserContext user, CancellationToken ct)
    {
        var items = await Inbox(null, db, user.UserId, ct);
        // Keep the license query filtered by the current user's module and record permissions.
        var alerts = await db.Licenses.Where(l => !l.Organization.IsArchived && l.Type != LicenseType.Perpetual &&
                (l.Status == LicenseStatus.Expiring || l.Status == LicenseStatus.Expired))
            .GroupBy(l => l.OrganizationId).Select(g => new { OrganizationId = g.Key, Count = g.Count() }).ToListAsync(ct);
        var ids = alerts.Select(x => x.OrganizationId).ToArray();
        var orgs = await db.Organizations.Where(o => ids.Contains(o.Id) && !o.IsArchived)
            .Select(o => new { o.Id, o.Name, o.HiddenModules }).ToListAsync(ct);
        var licenses = from o in orgs
                       where !o.HiddenModules.Contains("licenses")
                       join alert in alerts on o.Id equals alert.OrganizationId
                       orderby o.Name
                       select new { alert.OrganizationId, OrganizationName = o.Name, alert.Count };
        return Results.Ok(new { items, licenses });
    }

    private sealed record Label(Guid Org, Guid Id, string Name);

    private static async Task<List<object>> Inbox(Guid? org, AppDbContext db, Guid userId, CancellationToken ct)
    {
        var memberships = db.UserOrganizations.Where(m => m.UserId == userId && m.User.IsActive &&
            !m.User.IsBlocked && !m.Organization.IsArchived && !m.Organization.IsDeleted);
        var notices = await db.MentionNotices.AsNoTracking().Where(n => (!org.HasValue || n.OrganizationId == org) &&
            n.RecipientId == userId && !n.Read && memberships.Any(m => m.OrganizationId == n.OrganizationId))
            .OrderByDescending(n => n.CreatedAt)
            .Select(n => new { n.Id, n.OrganizationId, OrganizationName = n.Organization.Name,
                n.Resource, n.RecordId, n.CommentId, n.CreatedAt,
                Actor = db.Users.Where(u => u.Id == n.ActorId).Select(u => u.DisplayName).FirstOrDefault() }).ToListAsync(ct);

        // Fetch only titles, once per module. The normal EF filters include item overrides and article publication.
        var labels = new Dictionary<(Guid Org, string Resource, Guid Id), string>();
        foreach (var module in notices.GroupBy(n => n.Resource))
        {
            var ids = module.Select(n => n.RecordId).Distinct().ToArray();
            IQueryable<T> Rows<T>() where T : BaseEntity => db.Set<T>().Where(x => ids.Contains(x.Id));
            var clients = memberships.Where(m => m.User.SystemRole == SystemRole.Client);
            IQueryable<Label>? query = module.Key switch
            {
                "tasks" => Rows<WorkTask>().Select(x => new Label(x.OrganizationId, x.Id, x.Title)),
                "incidents" => Rows<Incident>().Select(x => new Label(x.OrganizationId, x.Id, x.Title)),
                "assets" => Rows<Asset>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "projects" => Rows<Project>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "inventory" => Rows<InventoryEntry>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "networks" => Rows<Subnet>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "licenses" => Rows<License>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "contacts" => Rows<Contact>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "contracts" => Rows<Contract>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "plans" => Rows<Plan>().Select(x => new Label(x.OrganizationId, x.Id, x.Title)),
                "groups" => Rows<Group>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "warranty" => Rows<WarrantyItem>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "files" => Rows<StoredFile>().Select(x => new Label(x.OrganizationId, x.Id, x.Name)),
                "knowledge" => Rows<KnowledgeArticle>().Select(x => new Label(x.OrganizationId, x.Id, x.Title)),
                _ => null
            };
            if (query == null) continue;
            var rows = await query.ToListAsync(ct);
            // A client may see their own reports without being able to browse the board.
            if (module.Key == "tasks")
                rows.AddRange(await Rows<WorkTask>().IgnoreQueryFilters(["OrganizationAccess"])
                    .Where(x => x.CreatedByUserId == userId && clients.Any(m => m.OrganizationId == x.OrganizationId))
                    .Select(x => new Label(x.OrganizationId, x.Id, x.Title)).ToListAsync(ct));
            if (module.Key == "incidents")
                rows.AddRange(await Rows<Incident>().IgnoreQueryFilters(["OrganizationAccess"])
                    .Where(x => x.CreatedByUserId == userId && clients.Any(m => m.OrganizationId == x.OrganizationId))
                    .Select(x => new Label(x.OrganizationId, x.Id, x.Title)).ToListAsync(ct));
            foreach (var row in rows) labels[(row.Org, module.Key, row.Id)] = row.Name;
        }
        var result = new List<object>();
        foreach (var thread in notices.GroupBy(n => (n.OrganizationId, n.Resource, n.RecordId)))
        {
            if (!labels.TryGetValue(thread.Key, out var name)) continue;
            result.Add(new { Name = name, thread.Key.OrganizationId, thread.First().OrganizationName,
                thread.Key.Resource, thread.Key.RecordId,
                Notices = thread.Select(n => new { n.Id, n.CommentId, n.CreatedAt, n.Actor }) });
        }
        return result;
    }
}
