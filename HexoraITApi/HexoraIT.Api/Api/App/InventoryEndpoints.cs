using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;

namespace HexoraITApi.Api.App;

public static class InventoryEndpoints
{
    public static void MapInventoryEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/inventory").WithTags("Inventory").RequireAuthorization();
        group.MapGet("", async (Guid organizationId, [AsParameters] PaginationParameters pagination, InventoryService service,
            HttpResponse response, CancellationToken token) =>
            (await service.ListAsync(organizationId, pagination, token)).ToHttpResult(response))
            .Produces<List<InventoryDto>>().Produces(400).Produces(403);
        group.MapGet("/{id:guid}/history", async (Guid id, int? page, InventoryService service, CancellationToken token) =>
            (await service.HistoryAsync(id, page ?? 1, token)).ToHttpResult())
            .Produces<List<InventoryRevision>>().Produces(400).Produces(404);
        group.MapPost("", async (Guid organizationId, InventoryInput input, InventoryService service, CancellationToken token) =>
            (await service.SaveAsync(organizationId, null, input, token)).ToHttpResult())
            .Produces<Guid>().Produces(400).Produces(403).Produces(409);
        group.MapPut("/{id:guid}", async (Guid id, Guid organizationId, InventoryInput input, InventoryService service, CancellationToken token) =>
            (await service.SaveAsync(organizationId, id, input, token)).ToHttpResult())
            .Produces<Guid>().Produces(400).Produces(403).Produces(404).Produces(409);
        group.MapDelete("/{id:guid}", async (Guid id, int version, InventoryService service, CancellationToken token) =>
            (await service.DeleteAsync(id, version, token)).ToHttpResult())
            .Produces(204).Produces(403).Produces(404).Produces(409);
    }
}
