using System.Net;
using System.Net.Http.Headers;
using HexoraITApi.Application;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using PdfSharp.Pdf.IO;

namespace HexoraIT.Tests.Integration;

public class ProcedurePdfTests
{
    [Fact]
    public async Task ExportRequiresVisibleArticleWithStepsAndCurrentVersion()
    {
        using var factory = new SecurityWebApplicationFactory();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();
        var org = new Organization { Name = "IT" };
        var reader = new User { Email = "reader@procedure.test" };
        var outsider = new User { Email = "other@procedure.test" };
        var article = new KnowledgeArticle { OrganizationId = org.Id, Title = "Konfiguracja łączności", Version = 3,
            Steps = Enumerable.Range(1, 100).Select(i => new ProcedureStep(i == 3 ? new string('W', 500) :
                $"Sprawdź połączenie z siecią {i}.", i % 2 == 0 ? "Zespół IT" : "")).ToList() };
        var draft = new KnowledgeArticle { OrganizationId = org.Id, Title = "Draft", State = "draft", Steps = article.Steps };
        var empty = new KnowledgeArticle { OrganizationId = org.Id, Title = "Empty" };
        db.AddRange(org, reader, outsider, article, draft, empty);
        db.UserOrganizations.Add(new() { UserId = reader.Id, OrganizationId = org.Id, Role = OrgRole.ReadOnly });
        await db.SaveChangesAsync();
        using var client = factory.CreateClient();
        var jwt = scope.ServiceProvider.GetRequiredService<IJwtTokenService>();
        void Login(User u) => client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            jwt.CreateToken(u.Id, u.Email, u.SystemRole, u.SecurityStamp));
        string Url(KnowledgeArticle a) => $"/api/knowledge/{a.Id}/procedure.pdf?language=pl";
        Login(outsider);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Url(article))).StatusCode);
        Login(reader);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Url(draft))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Url(empty))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.GetAsync(Url(article) + "&version=2")).StatusCode);
        using var response = await client.GetAsync(Url(article) + "&version=3");
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.Equal("application/pdf", response.Content.Headers.ContentType?.MediaType);
        using var stream = new MemoryStream(await response.Content.ReadAsByteArrayAsync());
        using var pdf = PdfReader.Open(stream, PdfDocumentOpenMode.Import);
        Assert.True(pdf.PageCount > 1);
        Assert.Equal(article.Title, pdf.Info.Title);
    }
}
