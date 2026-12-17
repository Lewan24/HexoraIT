using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application;

public interface IClientReportService
{
    Task<ApiOperationResult> SaveIncidentAsync(Guid organizationId, Guid? id, ClientIncidentInput dto, CancellationToken token);
    Task<ApiOperationResult> PortalAsync(Guid organizationId, CancellationToken token, string? part = null);
    Task<ApiOperationResult> UpdateAsync(Guid organizationId, Guid id, CreateClientReportDto dto, CancellationToken token);
    Task<ApiOperationResult> CreateAsync(Guid organizationId, CreateClientReportDto dto, CancellationToken token = default);
}

public sealed class ClientReportService(AppDbContext db, ICurrentUserContext userContext, INotificationService? notifications = null) : IClientReportService
{
    private Task<UserOrganization?> ClientAsync(Guid org, CancellationToken token) =>
        db.UserOrganizations.Include(m => m.User).SingleOrDefaultAsync(m => m.OrganizationId == org &&
            m.UserId == userContext.UserId && m.User.SystemRole == SystemRole.Client && m.User.IsActive &&
            !m.User.IsBlocked && !m.Organization.IsArchived && !m.Organization.IsDeleted, token);

    // Reports are available independently of access to the general task board.
    private IQueryable<WorkTask> Mine(Guid org) => db.Tasks.IgnoreQueryFilters(["OrganizationAccess"])
        .Where(t => t.OrganizationId == org && t.CreatedByUserId == userContext.UserId);

    private IQueryable<Incident> MyIncidents(Guid org) => db.Incidents.IgnoreQueryFilters(["OrganizationAccess"])
        .Where(i => i.OrganizationId == org && i.CreatedByUserId == userContext.UserId);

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
        // The portal never returns internal resolution notes, tags or asset links.
        var incidents = await MyIncidents(organizationId).OrderByDescending(i => i.CreatedAt).ThenBy(i => i.Id)
            .Select(i => new ClientIncidentDto(i.Id, i.Title, i.Description, i.Severity, i.Status, i.CreatedAt ?? i.OccurredAt,
                i.OccurredAt, i.AffectedSystems, !i.ClientEditLocked && i.Status == IncidentStatus.Open, i.PhotoIds))
            .ToListAsync(token);
        return new(200, new { card, caretaker, reports, incidents });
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
        if (notifications is not null)
            await notifications.NotifyAsync(organizationId, "client_task_updated", "Aktualizacja zgłoszenia",
                $"Klient zmienił zgłoszenie „{task.Title}”. Priorytet: {task.Priority}.", token, task.Id);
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
        if (notifications is not null)
            await notifications.NotifyAsync(organizationId, "client_task_created", "Nowe zgłoszenie klienta",
                $"{task.CreatedByName} zgłasza: „{task.Title}”. Priorytet: {task.Priority}.", token, task.Id);
        return new(StatusCodes.Status200OK, new ClientReportResultDto(task.Id, task.Title, task.CreatedAt));
    }

    public async Task<ApiOperationResult> SaveIncidentAsync(Guid organizationId, Guid? id, ClientIncidentInput dto, CancellationToken token)
    {
        var member = await ClientAsync(organizationId, token);
        if (member is null) return new(403);
        if (string.IsNullOrWhiteSpace(dto.Title) || string.IsNullOrWhiteSpace(dto.Description) ||
            dto.Severity is not { } severity || !Enum.IsDefined(severity) || dto.OccurredAt is not { } occurred ||
            occurred == default || occurred > DateTimeOffset.UtcNow.AddMinutes(5) || dto.AffectedSystems is null) return new(400);

        Incident item;
        if (id.HasValue)
        {
            var existing = await MyIncidents(organizationId).SingleOrDefaultAsync(i => i.Id == id, token);
            if (existing is null) return new(404);
            if (existing.ClientEditLocked || existing.Status != IncidentStatus.Open) return new(409);
            item = existing;
        }
        else
        {
            item = new Incident
            {
                OrganizationId = organizationId, Status = IncidentStatus.Open, CreatedAt = DateTime.UtcNow,
                CreatedByUserId = member.UserId, CreatedByName = member.User.DisplayName
            };
        }
        if (!TaskPhotos.Apply(db, item, dto.PhotoChanges)) return new(400);
        item.Title = dto.Title.Trim();
        item.Description = dto.Description.Trim();
        item.Severity = severity;
        item.AffectedSystems = dto.AffectedSystems.Select(s => s.Trim()).Where(s => s.Length > 0).Distinct().ToList();
        item.OccurredAt = occurred.UtcDateTime;
        if (!id.HasValue) db.Incidents.Add(item);
        try { await db.SaveChangesAsync(token); }
        catch (DbUpdateConcurrencyException) { return new(409); }
        if (id.HasValue) return new(204);
        if (notifications is not null)
            await notifications.NotifyAsync(organizationId, "incident_created", "Nowy incydent zgłoszony przez klienta",
                $"{item.CreatedByName} zgłasza incydent „{item.Title}”. Poziom: {item.Severity}.", token, item.Id);
        return new(200, new ClientReportResultDto(item.Id, item.Title, item.CreatedAt!.Value));
    }
}
