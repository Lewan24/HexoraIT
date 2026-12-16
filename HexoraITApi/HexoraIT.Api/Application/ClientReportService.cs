using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IClientReportService
{
    Task<ApiOperationResult> PortalAsync(Guid organizationId, CancellationToken token, string? part = null);
    Task<ApiOperationResult> UpdateAsync(Guid organizationId, Guid id, CreateClientReportDto dto, CancellationToken token);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateClientReportDto dto, CancellationToken token = default);
}

public sealed class ClientReportService(AppDbContext db, ICurrentUserContext userContext) : IClientReportService
{
    private Task<UserOrganization?> ClientAsync(Guid org, CancellationToken token) =>
        db.UserOrganizations.Include(m => m.User).SingleOrDefaultAsync(m => m.OrganizationId == org &&
            m.UserId == userContext.UserId && m.User.SystemRole == SystemRole.Client && m.User.IsActive &&
            !m.User.IsBlocked && !m.Organization.IsArchived && !m.Organization.IsDeleted, token);

    // Reports are available independently of access to the general task board.
    private IQueryable<WorkTask> Mine(Guid org) => db.Tasks.IgnoreQueryFilters(["OrganizationAccess"])
        .Where(t => t.OrganizationId == org && t.CreatedByUserId == userContext.UserId);

    private static bool Valid(CreateClientReportDto dto) => Enum.IsDefined(dto.Priority) &&
        !string.IsNullOrWhiteSpace(dto.Title) && !string.IsNullOrWhiteSpace(dto.Description);

    public async Task<ApiOperationResult> PortalAsync(Guid organizationId, CancellationToken token, string? part = null)
    {
        var client = await ClientAsync(organizationId, token);
        if (client is null) return new(403);
        var card = part == "reports" || string.IsNullOrWhiteSpace(client.SupportCardJson) ? null :
            System.Text.Json.JsonSerializer.Deserialize<SupportCardDto>(client.SupportCardJson);
        var caretaker = card is null ? null : await db.UserOrganizations
            .Where(m => m.OrganizationId == organizationId && m.UserId == card.CaretakerId &&
                m.User.SystemRole != SystemRole.Client && m.User.IsActive && !m.User.IsBlocked)
            .Select(m => m.User.DisplayName).SingleOrDefaultAsync(token);
        if (part == "contact") return new(200, new { card, caretaker });
        var reports = await Mine(organizationId).OrderByDescending(t => t.CreatedAt).ThenBy(t => t.Id)
            .Select(t => new ClientReportDto(t.Id, t.Title, t.Description, t.Priority, t.Status, t.CreatedAt,
                !t.ClientEditLocked && t.Status == WorkTaskStatus.Todo && string.IsNullOrWhiteSpace(t.Assignee), t.PhotoIds)).ToListAsync(token);
        return new(200, new { card, caretaker, reports });
    }

    public async Task<ApiOperationResult> UpdateAsync(Guid organizationId, Guid id, CreateClientReportDto dto, CancellationToken token)
    {
        if (await ClientAsync(organizationId, token) is null) return new(403);
        if (!Valid(dto)) return new(400);
        var task = await Mine(organizationId).SingleOrDefaultAsync(t => t.Id == id, token);
        if (task is null) return new(404);
        if (task.ClientEditLocked || task.Status != WorkTaskStatus.Todo || !string.IsNullOrWhiteSpace(task.Assignee)) return new(409);
        if (!TaskPhotos.Apply(db, task, dto.PhotoChanges)) return new(400);
        task.Title = dto.Title.Trim();
        task.Description = dto.Description.Trim();
        task.Priority = dto.Priority;
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        return new(204);
    }

    public async Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateClientReportDto dto, CancellationToken token = default)
    {
        var member = await ClientAsync(organizationId, token);
        if (member is null) return new(403);
        if (!Valid(dto)) return new(400);
        var user = member.User;
        var task = new WorkTask
        {
            OrganizationId = organizationId, Title = dto.Title.Trim(), Description = dto.Description.Trim(),
            Priority = dto.Priority, Status = WorkTaskStatus.Todo, CreatedAt = DateTime.UtcNow,
            CreatedByUserId = user.Id, CreatedByName = user.DisplayName
        };
        if (!TaskPhotos.Apply(db, task, dto.PhotoChanges)) return new(400);
        db.Tasks.Add(task); await db.SaveChangesAsync(token);
        return new(StatusCodes.Status200OK, new ClientReportResultDto(task.Id, task.Title, task.CreatedAt));
    }
}
