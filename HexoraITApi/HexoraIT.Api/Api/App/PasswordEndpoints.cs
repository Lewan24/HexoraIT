using HexoraITApi.Api;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;

namespace HexoraITApi.Api.App;

public static class PasswordEndpoints
{
    public static IEndpointRouteBuilder MapPasswordEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/passwords").WithTags("Passwords").RequireAuthorization();
        group.MapGet("", GetAllAsync).AddEndpointFilter<DataAnnotationsValidationFilter<PaginationParameters>>().Produces<List<PasswordListDto>>().Produces(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status403Forbidden);
        group.MapGet("/{id:guid}/reveal", RevealAsync).Produces<string>().Produces(StatusCodes.Status404NotFound);
        group.MapPost("", CreateAsync).AddEndpointFilter<DataAnnotationsValidationFilter<CreatePasswordDto>>().Produces<PasswordListDto>().ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden);
        group.MapPost("/import", ImportAsync).Produces<List<PasswordListDto>>().Produces(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status409Conflict);
        group.MapPut("/{id:guid}", UpdateAsync).AddEndpointFilter<DataAnnotationsValidationFilter<UpdatePasswordDto>>().Produces(StatusCodes.Status204NoContent).ProducesValidationProblem().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        group.MapPost("/trash", async (Guid organizationId, Guid[] ids, IPasswordVaultService service, CancellationToken token) =>
            (await service.TrashManyAsync(organizationId, ids, token)).ToHttpResult())
            .Produces(204).Produces(400).Produces(403).Produces(404).Produces(409);
        group.MapDelete("/{id:guid}", DeleteAsync).Produces(StatusCodes.Status204NoContent).Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        group.MapPatch("/{id:guid}/star", ToggleStarAsync).Produces<PasswordStarredDto>().Produces(StatusCodes.Status403Forbidden).Produces(StatusCodes.Status404NotFound);
        group.MapGet("/folders", async (Guid organizationId, IPasswordVaultService service, CancellationToken token) =>
            (await service.GetFoldersAsync(organizationId, token)).ToHttpResult());
        group.MapPost("/folders", async (Guid organizationId, CreatePasswordFolderDto dto, IPasswordVaultService service, CancellationToken token) =>
            (await service.CreateFolderAsync(organizationId, dto, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreatePasswordFolderDto>>();
        group.MapPut("/folders/{id:guid}", async (Guid organizationId, Guid id, RenamePasswordFolderDto dto, IPasswordVaultService service, CancellationToken token) =>
            (await service.RenameFolderAsync(organizationId, id, dto, token)).ToHttpResult())
            .AddEndpointFilter<DataAnnotationsValidationFilter<RenamePasswordFolderDto>>();
        group.MapDelete("/folders/{id:guid}", async (Guid organizationId, Guid id, Guid? destinationId, IPasswordVaultService service, CancellationToken token) =>
            (await service.DeleteFolderAsync(organizationId, id, destinationId, token)).ToHttpResult());
        group.MapPatch("/folders/{id:guid}/move", async (Guid organizationId, Guid id, MovePasswordDto dto, IPasswordVaultService service, CancellationToken token) =>
            (await service.MoveFolderAsync(organizationId, id, dto.FolderId, token)).ToHttpResult());
        group.MapPatch("/{id:guid}/move", async (Guid id, MovePasswordDto dto, IPasswordVaultService service, CancellationToken token) =>
            (await service.MovePasswordAsync(id, dto.FolderId, token)).ToHttpResult());
        group.MapGet("/trash", async (Guid organizationId, [AsParameters] PaginationParameters pagination, IPasswordVaultService service, HttpResponse response, CancellationToken token) =>
            (await service.GetTrashAsync(organizationId, pagination, token)).ToHttpResult(response))
            .AddEndpointFilter<DataAnnotationsValidationFilter<PaginationParameters>>();
        group.MapPost("/trash/{id:guid}/restore", async (Guid id, IPasswordVaultService service, CancellationToken token) =>
            (await service.RestoreAsync(id, token)).ToHttpResult());
        return endpoints;
    }
    private static async Task<IResult> GetAllAsync(Guid? organizationId, [AsParameters] PaginationParameters pagination, IPasswordVaultService service, HttpResponse response, CancellationToken token) => (await service.GetAllAsync(organizationId, pagination, token)).ToHttpResult(response);
    private static async Task<IResult> RevealAsync(Guid id, IPasswordVaultService service, CancellationToken token) => (await service.RevealAsync(id, token)).ToHttpResult();
    private static async Task<IResult> CreateAsync(Guid organizationId, CreatePasswordDto dto, IPasswordVaultService service, CancellationToken token) => (await service.CreateAsync(organizationId, dto, token)).ToHttpResult();
    private static async Task<IResult> ImportAsync(Guid organizationId, List<ImportPasswordDto?> entries, IPasswordVaultService service, CancellationToken token) => (await service.ImportAsync(organizationId, entries, token)).ToHttpResult();
    private static async Task<IResult> UpdateAsync(Guid id, UpdatePasswordDto dto, IPasswordVaultService service, CancellationToken token) => (await service.UpdateAsync(id, dto, token)).ToHttpResult();
    private static async Task<IResult> DeleteAsync(Guid id, IPasswordVaultService service, CancellationToken token) => (await service.DeleteAsync(id, token)).ToHttpResult();
    private static async Task<IResult> ToggleStarAsync(Guid id, IPasswordVaultService service, CancellationToken token) => (await service.ToggleStarAsync(id, token)).ToHttpResult();
}
