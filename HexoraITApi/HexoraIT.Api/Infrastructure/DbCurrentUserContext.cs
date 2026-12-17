using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Infrastructure;

public interface ICurrentUserContext
{
    Guid UserId { get; }
    Task<bool> HasAccessAsync(Guid organizationId);
    Task<HashSet<Guid>> GetWritableResourceIdsAsync(Guid organizationId, string resource, IReadOnlyCollection<Guid> resourceIds, CancellationToken token = default);
    Task<OrgRole?> GetRoleAsync(Guid organizationId);
    Task<List<Guid>> GetAccessibleOrganizationIdsAsync();
    Task<bool> HasPermissionAsync(Guid organizationId, string resource, bool write = false, Guid? resourceId = null);
}

public class DbCurrentUserContext(AppDbContext db, ICurrentUserIdProvider idProvider) : ICurrentUserContext
{
    public Guid UserId => idProvider.UserId ?? throw new InvalidOperationException("No authenticated user.");

    public async Task<bool> HasPermissionAsync(Guid organizationId, string resource, bool write = false, Guid? resourceId = null)
    {
        var membership = await db.UserOrganizations.AsNoTracking()
            .Where(m => m.UserId == UserId && m.OrganizationId == organizationId && !m.Organization.IsDeleted)
            .Select(m => new { m.Role, m.CustomRoleId, m.User.SystemRole })
            .FirstOrDefaultAsync();
        if (membership is null || !OrganizationResources.All.Contains(resource)) return false;
        if (membership.SystemRole == SystemRole.Client)
        {
            if (resource is "dashboard" or "settings" or "data-transfer") return false;
            if (write && resource is ("tasks" or "incidents")) return false;
            var permissions = await db.ClientPermissions.AsNoTracking()
                .Where(p => p.UserId == UserId && p.OrganizationId == organizationId && p.Resource == resource).ToListAsync();
            if (resourceId is null && !write) return permissions.Any(p => p.CanRead);
            var rule = permissions.FirstOrDefault(p => resourceId != null && p.ResourceId == resourceId)
                ?? permissions.FirstOrDefault(p => p.ResourceId == Guid.Empty);
            return rule is not null && rule.CanRead && (!write || rule.CanWrite);
        }
        if (membership.CustomRoleId is null)
            return OrganizationResources.RequiresAdministrator(resource)
                ? membership.Role >= OrgRole.Admin : !write || membership.Role >= OrgRole.Member;

        var rules = await db.RolePermissions.AsNoTracking()
            .Where(p => p.RoleId == membership.CustomRoleId && p.Resource == resource &&
                (resourceId == null || p.ResourceId == Guid.Empty || p.ResourceId == resourceId))
            .ToListAsync();
        var module = rules.FirstOrDefault(p => p.ResourceId == Guid.Empty);
        var item = rules.FirstOrDefault(p => p.ResourceId == resourceId && p.ResourceId != Guid.Empty);
        var effective = item ?? module;
        if (resourceId is null && !write)
            return rules.Any(p => p.CanRead);
        return effective is not null && effective.CanRead && (!write || effective.CanWrite);
    }

    // Resolve one module and its individual overrides in a fixed number of queries,
    // so bulk ordering/synchronization does not issue a permission query per record.
    public async Task<HashSet<Guid>> GetWritableResourceIdsAsync(Guid organizationId, string resource, IReadOnlyCollection<Guid> resourceIds, CancellationToken token = default)
    {
        if (!OrganizationResources.All.Contains(resource) || resourceIds.Count == 0) return [];
        var membership = await db.UserOrganizations.AsNoTracking()
            .Where(m => m.UserId == UserId && m.OrganizationId == organizationId && !m.Organization.IsDeleted)
            .Select(m => new { m.Role, m.CustomRoleId, m.User.SystemRole }).FirstOrDefaultAsync(token);
        if (membership is null) return [];
        if (membership.SystemRole == SystemRole.Client && resource is "dashboard" or "settings" or "tasks") return [];
        if (membership.SystemRole != SystemRole.Client && membership.CustomRoleId is null)
            return membership.Role >= OrgRole.Member ? resourceIds.ToHashSet() : [];
        var rules = membership.SystemRole == SystemRole.Client
            ? await db.ClientPermissions.AsNoTracking().Where(p => p.UserId == UserId && p.OrganizationId == organizationId && p.Resource == resource)
                .Select(p => new { p.ResourceId, p.CanRead, p.CanWrite }).ToListAsync(token)
            : await db.RolePermissions.AsNoTracking().Where(p => p.RoleId == membership.CustomRoleId && p.Resource == resource)
                .Select(p => new { p.ResourceId, p.CanRead, p.CanWrite }).ToListAsync(token);
        var byId = rules.ToDictionary(rule => rule.ResourceId);
        byId.TryGetValue(Guid.Empty, out var module);
        return resourceIds.Where(id => { var effective = byId.GetValueOrDefault(id) ?? module; return effective is { CanRead: true, CanWrite: true }; }).ToHashSet();
    }

    public async Task<bool> HasAccessAsync(Guid organizationId) =>
        await db.UserOrganizations.AsNoTracking()
            .AnyAsync(uo => uo.UserId == UserId && uo.OrganizationId == organizationId && !uo.Organization.IsDeleted);

    public async Task<OrgRole?> GetRoleAsync(Guid organizationId) =>
        await db.UserOrganizations.AsNoTracking()
            .Where(uo => uo.UserId == UserId && uo.OrganizationId == organizationId)
            .Select(uo => (OrgRole?)(uo.User.SystemRole != SystemRole.Client && uo.CustomRoleId == null ? uo.Role : OrgRole.ReadOnly))
            .FirstOrDefaultAsync();

    public async Task<List<Guid>> GetAccessibleOrganizationIdsAsync() =>
        await db.UserOrganizations.AsNoTracking()
            .Where(uo => uo.UserId == UserId)
            .Select(uo => uo.OrganizationId)
            .ToListAsync();
}
