using HexoraITApi.Api;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;

namespace HexoraITApi.Api.App;

public static class AssetEndpoints
{
    public static IEndpointRouteBuilder MapAssetEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/assets")
            .WithTags("Assets")
            .RequireAuthorization();

        group.MapGet("/{id:guid}/photos/{photoId:guid}", async (Guid id, Guid photoId, IAssetService service, HttpResponse response, CancellationToken token) =>
        {
            var bytes = await service.PhotoAsync(id, photoId, token);
            response.Headers.CacheControl = "private, no-store";
            response.Headers.XContentTypeOptions = "nosniff";
            return bytes is null ? Results.NotFound() : Results.File(bytes, "image/jpeg");
        }).Produces(200, contentType: "image/jpeg").Produces(404);
        group.MapPut("/{id:guid}/photos", async (Guid id, List<TaskPhotoChange> changes, IAssetService service, CancellationToken token) =>
            (await service.PhotosAsync(id, changes, token)).ToHttpResult())
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(14_000_000))
            .Produces(204).Produces(400).Produces(403).Produces(404);

        group.MapGet("", GetAllAsync)
            .AddEndpointFilter<DataAnnotationsValidationFilter<PaginationParameters>>()
            .Produces<List<AssetDto>>()
            .Produces(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status403Forbidden);

        group.MapPut("/{id:guid}/relations/{mountId:guid}/position", async (Guid id, Guid mountId, MountPosition position, IAssetService service, CancellationToken token) =>
            (await service.MoveMountAsync(id, mountId, position, token)).ToHttpResult());
        group.MapPut("/{id:guid}/relations/{mountId:guid}/patch-cord", async (Guid id, Guid mountId, PatchCord cord,
            bool disconnect, IAssetService service, CancellationToken token) =>
            (await service.PatchCordAsync(id, mountId, cord, disconnect, token)).ToHttpResult());
        group.MapPut("/{id:guid}/disconnect-ports", async (Guid id, DisconnectPortsInput input, IAssetService service, CancellationToken token) =>
            (await service.DisconnectPortsAsync(id, input, token)).ToHttpResult());
        group.MapGet("/{id:guid}/wiring", async (Guid id, IAssetService service, CancellationToken token) =>
            (await service.WiringAsync(id, token)).ToHttpResult()).Produces<WiringDto>();
        group.MapPut("/{id:guid}/wiring/route", async (Guid id, CableRoute input, IAssetService service, CancellationToken token) =>
            (await service.RouteCableAsync(id, input, token)).ToHttpResult());
        group.MapPut("/{id:guid}/wiring", async (Guid id, NetworkCable input, IAssetService service, CancellationToken token) =>
            (await service.WireAsync(id, input, token)).ToHttpResult());
        group.MapPut("/{id:guid}/hardware", async (Guid id, HardwareInput input, IAssetService service, CancellationToken token) =>
            (await service.HardwareAsync(id, input, token)).ToHttpResult());
        group.MapGet("/hierarchy", async (Guid organizationId, IAssetService service, CancellationToken token) =>
            (await service.HierarchyAsync(organizationId, token)).ToHttpResult())
            .Produces<List<AssetHierarchyLink>>().Produces(403);
        group.MapGet("/locations", async (Guid organizationId, IAssetService service, CancellationToken token) =>
            (await service.LocationsAsync(organizationId, token)).ToHttpResult())
            .Produces<List<AssetLocationDto>>().Produces(403);

        group.MapPost("/locations", async (Guid organizationId, CreateAssetLocationDto dto, IAssetService service, CancellationToken token) =>
            (await service.CreateLocationAsync(organizationId, dto, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreateAssetLocationDto>>()
            .Produces<AssetLocationDto>(201).Produces(400).Produces(403).Produces(409);

        group.MapPut("/locations/{id:guid}", async (Guid organizationId, Guid id, RenameLocationDto dto, IAssetService service, CancellationToken token) =>
            (await service.EditLocationAsync(organizationId, id, dto.Name, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<RenameLocationDto>>()
            .Produces(204).Produces(400).Produces(403).Produces(404).Produces(409);

        group.MapDelete("/locations/{id:guid}", async (Guid organizationId, Guid id, IAssetService service, CancellationToken token) =>
            (await service.EditLocationAsync(organizationId, id, null, token)).ToHttpResult())
            .Produces(204).Produces(403).Produces(404).Produces(409);

        group.MapPatch("/locations", async (Guid organizationId, MoveAssetsDto dto, IAssetService service, CancellationToken token) =>
            (await service.MoveAsync(organizationId, dto, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<MoveAssetsDto>>()
            .Produces(204).Produces(400).Produces(403).Produces(404).Produces(409);

        group.MapGet("/{id:guid}", GetByIdAsync)
            .Produces<AssetDto>()
            .Produces(StatusCodes.Status404NotFound);

        group.MapPost("", CreateAsync)
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreateAssetDto>>()
            .Produces<AssetDto>(StatusCodes.Status201Created)
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status403Forbidden);

        group.MapPut("/{id:guid}", UpdateAsync)
            .AddEndpointFilter<DataAnnotationsValidationFilter<UpdateAssetDto>>()
            .ProducesValidationProblem()
            .Produces(StatusCodes.Status204NoContent)
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound);

        group.MapDelete("/{id:guid}", DeleteAsync)
            .Produces(StatusCodes.Status409Conflict)
            .Produces(StatusCodes.Status204NoContent)
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound);

        group.MapPatch("/{id:guid}/star", ToggleStarAsync)
            .Produces<AssetStarredDto>()
            .Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound);

        group.MapGet("/{id:guid}/history", async (Guid id, int? page, IAssetService service, HttpResponse response, CancellationToken token) =>
        {
            response.Headers.CacheControl = "no-store";
            return (await service.GetHistoryAsync(id, page ?? 1, token)).ToHttpResult();
        }).Produces<AssetHistoryPage>().Produces(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status404NotFound);

        group.MapGet("/{id:guid}/relations", async (Guid id, IAssetService service, CancellationToken token) =>
            (await service.GetRelationsAsync(id, token)).ToHttpResult())
            .Produces<List<AssetRelationDto>>().Produces(StatusCodes.Status404NotFound);

        group.MapPost("/{id:guid}/relations", async (Guid id, CreateAssetRelationDto dto, IAssetService service, CancellationToken token) =>
            (await service.AddRelationAsync(id, dto, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreateAssetRelationDto>>()
            .Produces<AssetRelationDto>(StatusCodes.Status201Created).ProducesValidationProblem()
            .Produces(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status403Forbidden)
            .Produces(StatusCodes.Status404NotFound).Produces(StatusCodes.Status409Conflict);

        group.MapDelete("/{id:guid}/relations/{relationId:guid}", async (Guid id, Guid relationId, IAssetService service, CancellationToken token) =>
            (await service.RemoveRelationAsync(id, relationId, token)).ToHttpResult())
            .Produces(StatusCodes.Status204NoContent).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);

        return endpoints;
    }

    private static async Task<IResult> GetAllAsync(
        Guid? organizationId,
        [AsParameters] PaginationParameters pagination,
        IAssetService assetService,
        HttpResponse response,
        CancellationToken cancellationToken) =>
        (await assetService.GetAllAsync(organizationId, pagination, cancellationToken)).ToHttpResult(response);

    private static async Task<IResult> GetByIdAsync(
        Guid id,
        IAssetService assetService,
        CancellationToken cancellationToken) =>
        (await assetService.GetByIdAsync(id, cancellationToken)).ToHttpResult();

    private static async Task<IResult> CreateAsync(
        Guid organizationId,
        CreateAssetDto dto,
        IAssetService assetService,
        CancellationToken cancellationToken) =>
        (await assetService.CreateAsync(organizationId, dto, cancellationToken)).ToHttpResult();

    private static async Task<IResult> UpdateAsync(
        Guid id,
        UpdateAssetDto dto,
        IAssetService assetService,
        CancellationToken cancellationToken) =>
        (await assetService.UpdateAsync(id, dto, cancellationToken)).ToHttpResult();

    private static async Task<IResult> DeleteAsync(
        Guid id,
        IAssetService assetService,
        CancellationToken cancellationToken) =>
        (await assetService.DeleteAsync(id, cancellationToken)).ToHttpResult();

    private static async Task<IResult> ToggleStarAsync(
        Guid id,
        IAssetService assetService,
        CancellationToken cancellationToken) =>
        (await assetService.ToggleStarAsync(id, cancellationToken)).ToHttpResult();
}
