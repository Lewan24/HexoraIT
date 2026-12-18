using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Api.App;

internal static class WorkspaceOverview
{
    internal record Entry(Guid OrganizationId, Guid Id, string View, string Title, DateOnly? Date, string? Status);

    internal static async Task<IResult> GetAsync(AppDbContext db, ICurrentUserContext user, HttpResponse response, CancellationToken token)
    {
        response.Headers.CacheControl = "private, no-store";
        var memberships = db.UserOrganizations.Where(m => m.UserId == user.UserId &&
            m.User.SystemRole != SystemRole.Client && !m.Organization.IsArchived && !m.Organization.IsDeleted &&
            (m.CustomRoleId == null || db.RolePermissions.Any(p => p.RoleId == m.CustomRoleId &&
                p.Resource == "dashboard" && p.CanRead)));
        // HiddenModules is stored as JSON. Resolve it once, keeping the normal EF record filters on each query.
        var organizations = await memberships.Select(m => new { m.OrganizationId, m.Organization.HiddenModules })
            .ToListAsync(token);
        Guid[] Visible(string resource) => organizations.Where(o => !o.HiddenModules.Contains(resource))
            .Select(o => o.OrganizationId).ToArray();

        var tasks = Visible("tasks");
        var entries = await db.Tasks.Where(t => tasks.Contains(t.OrganizationId) && t.Status != WorkTaskStatus.Done)
            .Select(t => new Entry(t.OrganizationId, t.Id, "tasks", t.Title, t.DueDate,
                t.Status == WorkTaskStatus.Todo ? "todo" : "in-progress")).ToListAsync(token);
        var incidents = Visible("incidents");
        entries.AddRange(await db.Incidents.Where(i => incidents.Contains(i.OrganizationId) &&
                (i.Status == IncidentStatus.Open || i.Status == IncidentStatus.Investigating))
            .Select(i => new Entry(i.OrganizationId, i.Id, "incidents", i.Title, null,
                i.Severity == IncidentSeverity.Critical ? "critical" : i.Severity == IncidentSeverity.High ? "high" :
                i.Severity == IncidentSeverity.Medium ? "medium" : "low")).ToListAsync(token));
        var plans = Visible("plans");
        entries.AddRange(await db.Plans.Where(p => plans.Contains(p.OrganizationId) &&
                (p.Status == PlanStatus.Planned || p.Status == PlanStatus.InProgress))
            .Select(p => new Entry(p.OrganizationId, p.Id, "plans", p.Title, p.TargetDate,
                p.Status == PlanStatus.Planned ? "planned" : "in-progress")).ToListAsync(token));

        // Audits are outside the BaseEntity query filter and require module access as well.
        var audits = Visible("audit-history");
        entries.AddRange(await db.OrganizationAudits.Where(a => audits.Contains(a.OrganizationId) &&
                (a.Status == "planned" || a.Status == "in-progress") &&
                memberships.Any(m => m.OrganizationId == a.OrganizationId && (m.CustomRoleId == null ||
                    (db.RolePermissions.Any(p => p.RoleId == m.CustomRoleId && p.Resource == "audit-history" &&
                        p.ResourceId == Guid.Empty && p.CanRead) &&
                     !db.RolePermissions.Any(p => p.RoleId == m.CustomRoleId && p.Resource == "audit-history" &&
                        p.ResourceId == a.Id && !p.CanRead)))))
            .Select(a => new Entry(a.OrganizationId, a.Id, "audits", a.Title, a.PlannedCompletionOn ?? a.AuditDate, a.Status))
            .ToListAsync(token));

        // Allow for the user's time zone. The UI applies the exact local calendar window.
        var start = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1);
        var end = start.AddDays(32);
        var licenses = Visible("licenses");
        entries.AddRange(await db.Licenses.Where(l => licenses.Contains(l.OrganizationId) &&
                l.Status != LicenseStatus.Inactive && l.ExpiryDate >= start && l.ExpiryDate <= end)
            .Select(l => new Entry(l.OrganizationId, l.Id, "licenses", l.Name, l.ExpiryDate, null)).ToListAsync(token));
        var warranties = Visible("warranty");
        entries.AddRange(await db.WarrantyItems.Where(w => warranties.Contains(w.OrganizationId) &&
                w.WarrantyEndDate >= start && w.WarrantyEndDate <= end)
            .Select(w => new Entry(w.OrganizationId, w.Id, "warranty", w.Name, w.WarrantyEndDate, null)).ToListAsync(token));
        var contracts = Visible("contracts");
        var agreements = await db.Contracts.Where(c => contracts.Contains(c.OrganizationId) && c.Status != ContractStatus.Draft &&
                (c.Service != null || (c.EndDate >= start && c.EndDate <= end)))
            .Select(c => new { c.OrganizationId, c.Id, c.Name, c.EndDate, c.Service }).ToListAsync(token);
        foreach (var c in agreements)
        {
            void Include(DateOnly? date, string kind)
            {
                if (date >= start && date <= end)
                    entries.Add(new Entry(c.OrganizationId, c.Id, "contracts", c.Name, date, kind));
            }
            Include(c.Service?.NoticeDate, "Cancellation deadline");
            Include(c.Service?.RenewalDate, "Renewal date");
            if (c.Service?.Scheduled != true) Include(c.EndDate, "Expiry");
        }
        return Results.Ok(entries);
    }
}
