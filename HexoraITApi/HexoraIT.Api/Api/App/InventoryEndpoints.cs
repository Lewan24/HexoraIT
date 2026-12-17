using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;

namespace HexoraITApi.Api.App;

public static class InventoryEndpoints
{
    public static void MapInventoryEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var counts = endpoints.MapGroup("/api/stocktakes").WithTags("Inventory").RequireAuthorization();
        counts.MapGet("", async (Guid organizationId, StocktakeService service, CancellationToken token) =>
            (await service.ListAsync(organizationId, token)).ToHttpResult()).Produces<List<CountHeader>>().Produces(403);
        counts.MapGet("/{id:guid}", async (Guid organizationId, Guid id, StocktakeService service, CancellationToken token) =>
            (await service.GetAsync(organizationId, id, token)).ToHttpResult()).Produces<CountSheet>().Produces(403).Produces(404);
        counts.MapPost("", async (Guid organizationId, StartCount input, StocktakeService service, CancellationToken token) =>
            (await service.StartAsync(organizationId, input, token)).ToHttpResult()).Produces<CountSheet>().Produces(400).Produces(403).Produces(409);
        counts.MapPatch("/{id:guid}", async (Guid organizationId, Guid id, CountAction input, StocktakeService service, CancellationToken token) =>
            (await service.ChangeAsync(organizationId, id, input, token)).ToHttpResult()).Produces<CountSheet>().Produces(400).Produces(403).Produces(404).Produces(409);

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
