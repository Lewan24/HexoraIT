using HexoraITApi.Infrastructure;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.AuditRepository;

internal static class AuditJournalCapture
{
    internal const string Link = "audit.journal.link";
    internal const string Operation = "audit.journal.operation";
    internal const string Resource = "audit.journal.resource";
    internal const string Outcome = "audit.journal.outcome";

    public static async Task InvokeAsync(HttpContext context, RequestDelegate next)
    {
        var failed = false;
        try { await next(context); }
        catch { failed = true; throw; }
        finally
        {
            var route = (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText;
            if (route is not null && (route.StartsWith("/api/audit-share", StringComparison.Ordinal) ||
                route.StartsWith("/api/organizations/", StringComparison.Ordinal)))
            {
                try { await CaptureAsync(context, route, failed); }
                catch (Exception error)
                {
                    var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("HexoraIT.AuditJournal");
                    logger.LogError("Audit journal append failed ({ErrorType}). TraceId={TraceId}", error.GetType().Name, context.TraceIdentifier);
                }
            }
        }
    }

    private static async Task CaptureAsync(HttpContext context, string route, bool failed)
    {
        var status = failed ? 500 : context.Response.StatusCode;
        var publicSource = route.StartsWith("/api/audit-share", StringComparison.Ordinal);
        var method = context.Request.Method;
        var actor = context.User.Identity?.IsAuthenticated == true && Guid.TryParse(context.User.FindFirst("sub")?.Value, out var user)
            ? user : (Guid?)null;
        var resource = context.Items[Resource] as Guid? ?? RouteId(context, "materialId") ?? RouteId(context, "attachmentId");
        var link = context.Items[Link] as Guid? ?? RouteId(context, "linkId");
        var operation = context.Items[Operation] as string ?? Classify(route, method);
        if (operation is null) return;
        var result = context.RequestAborted.IsCancellationRequested ? "aborted"
            : context.Items[Outcome] as string ?? (status < 400 ? "success" : status >= 500 ? "error" : "denied");
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var token = timeout.Token;
        await using var scope = context.RequestServices.GetRequiredService<IServiceScopeFactory>().CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var journal = scope.ServiceProvider.GetRequiredService<AuditJournal>();
        if (publicSource)
        {
            if (link is not Guid publicLink) return;
            var target = await db.AuditShareLinks.Where(l => l.Id == publicLink).Select(l => (Guid?)l.AuditId).SingleOrDefaultAsync(token);
            if (target is Guid publicAudit)
                await journal.AppendAsync(publicAudit, null, resource, publicLink, "public_" + operation, result, status, token);
            return;
        }
        if (actor is null || status is 401 or 403) return;
        var org = RouteId(context, "organizationId") ?? RouteId(context, "orgId") ?? RouteId(context, "id");
        if (org is null) return;
        var inOrg = db.OrganizationAudits.AsNoTracking().Where(a => a.OrganizationId == org);
        if (operation == "permissions_changed")
        {
            if (status >= 400) return;
            var sessions = db.AuditUnlockSessions.Where(s => inOrg.Any(a => a.Id == s.AuditId));
            var revoked = await sessions.Select(s => s.Id).ToArrayAsync(token);
            await sessions.ExecuteDeleteAsync(token);
            var cache = scope.ServiceProvider.GetRequiredService<AuditSessionCache>();
            foreach (var id in revoked) await cache.DeleteAsync(id);
            foreach (var audit in await inOrg.Select(a => a.Id).ToArrayAsync(token))
                await journal.AppendAsync(audit, actor, RouteId(context, "roleId") ?? RouteId(context, "userId") ??
                    RouteId(context, "clientId"), null, operation, result, status, token);
            return;
        }

        if (RouteId(context, "auditId") is Guid auditId && await inOrg.AnyAsync(a => a.Id == auditId, token))
            await journal.AppendAsync(auditId, actor, resource ?? link, null, operation, result, status, token);
    }

    private static Guid? RouteId(HttpContext context, string key) =>
        Guid.TryParse(context.Request.RouteValues[key]?.ToString(), out var id) ? id : null;

    internal static string? Classify(string route, string method)
    {
        if (route.EndsWith("/activity/verify", StringComparison.Ordinal)) return null;
        if (route.Contains("/audit-history/", StringComparison.Ordinal))
        {
            if (route.EndsWith("/unlock", StringComparison.Ordinal)) return "repository_unlock";
            if (route.EndsWith("/lock", StringComparison.Ordinal)) return "repository_lock";
            if (route.EndsWith("/initialize", StringComparison.Ordinal)) return "repository_initialized";
            if (route.EndsWith("/change-password", StringComparison.Ordinal)) return "audit_password_changed";
            if (route.EndsWith("/upload", StringComparison.Ordinal)) return "material_uploaded";
            if (route.EndsWith("/import", StringComparison.Ordinal)) return "material_imported";
            if (route.EndsWith("/copy", StringComparison.Ordinal)) return "material_copied";
            if (route.EndsWith("/folders", StringComparison.Ordinal) && method == "POST") return "folder_created";
            if (route.EndsWith("/verify", StringComparison.Ordinal)) return "material_verified";
            if (route.EndsWith("/preview", StringComparison.Ordinal)) return "material_previewed";
            if (route.EndsWith("/download", StringComparison.Ordinal) || route.Contains("/attachments/", StringComparison.Ordinal)) return "material_downloaded";
            if (route.EndsWith("/zip", StringComparison.Ordinal)) return "zip_exported";
            if (route.EndsWith("/materials/{materialId:guid}", StringComparison.Ordinal))
                return method switch { "PUT" => "material_updated", "DELETE" => "material_deleted", _ => null };
            if (route.EndsWith("/updates/{updateId:guid}", StringComparison.Ordinal)) return "audit_note_appended";
            if (route.EndsWith("/audit-history/{auditId:guid}", StringComparison.Ordinal))
                return method switch { "POST" => "audit_created", "PUT" => "audit_updated", _ => null };
        }
        if (method is "POST" or "PUT" or "DELETE" && !route.Contains("/audit-history", StringComparison.Ordinal) &&
            (route.Contains("/roles", StringComparison.Ordinal) || route.Contains("/members", StringComparison.Ordinal) ||
            route.Contains("/clients", StringComparison.Ordinal) || route.EndsWith("/customization", StringComparison.Ordinal)))
            return "permissions_changed";
        return null;
    }
}
