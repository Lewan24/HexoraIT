using HexoraITApi.Api;
using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;

namespace HexoraITApi.Api.App;

public static class ClientReportEndpoints
{
    public static IEndpointRouteBuilder MapClientReportEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/organizations/{organizationId:guid}/reports", CreateAsync)
            .WithTags("Client Reports").RequireAuthorization()
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreateClientReportDto>>()
            .Produces<ClientReportResultDto>().ProducesValidationProblem().Produces(StatusCodes.Status400BadRequest).Produces(StatusCodes.Status403Forbidden);
        endpoints.MapGet("/api/organizations/{organizationId:guid}/reports/portal",
            async (Guid organizationId, IClientReportService service, CancellationToken token, string? part) =>
                (await service.PortalAsync(organizationId, token, part)).ToHttpResult())
            .WithTags("Client Reports").RequireAuthorization();
        endpoints.MapPut("/api/organizations/{organizationId:guid}/reports/{id:guid}",
            async (Guid organizationId, Guid id, CreateClientReportDto dto, IClientReportService service, CancellationToken token) =>
                (await service.UpdateAsync(organizationId, id, dto, token)).ToHttpResult())
            .WithTags("Client Reports").RequireAuthorization()
            .AddEndpointFilter<DataAnnotationsValidationFilter<CreateClientReportDto>>();
        return endpoints;
    }
    private static async Task<IResult> CreateAsync(Guid organizationId, CreateClientReportDto dto, IClientReportService service, CancellationToken token) =>
        (await service.CreateAsync(organizationId, dto, token)).ToHttpResult();
}
