using FluentAssertions;
using HexoraIT.Tests.Fakes;
using HexoraITApi.Domain;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraIT.Tests.Application;

public sealed class PostgreSqlQueryTranslationTests
{
    [Fact]
    public void ProductionProvider_TranslatesServiceListProjectionsWithoutConnectingToDatabase()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=127.0.0.1;Database=translation_only;Username=translation_only;Password=translation_only")
            .Options;
        using var db = new AppDbContext(options, new FakeCurrentUserIdProvider { UserId = Guid.NewGuid() });
        var mapper = new AppMapper();

        var queries = new (string Name, IQueryable Query)[]
        {
            ("admin users", db.Users
                .Select(user => new { user.Id, user.Email, user.DisplayName, user.SystemRole, user.IsBlocked, user.CreatedAt })),
            ("organization summaries", db.UserOrganizations
                .Select(item => new { item.OrganizationId, item.Organization.Name, item.Role })),
            ("organization members", db.UserOrganizations
                .Select(item => new OrgMemberDto(item.UserId, item.User.Email, item.User.DisplayName, item.Role,
                    item.CustomRoleId, item.CustomRole == null ? null : item.CustomRole.Name, item.User.SystemRole))),
            ("assets", mapper.Project(db.Assets)),
            ("passwords", mapper.Project(db.Passwords)),
            ("subnets", mapper.Project(db.Subnets)),
            ("licenses", mapper.Project(db.Licenses)),
            ("contacts", mapper.Project(db.Contacts)),
            ("plans", mapper.Project(db.Plans)),
            ("incidents", mapper.Project(db.Incidents)),
            ("knowledge", mapper.Project(db.KnowledgeArticles)),
            ("projects", mapper.Project(db.Projects)),
            ("tasks", mapper.Project(db.Tasks)),
            ("groups", mapper.Project(db.Groups)),
            ("folders", mapper.Project(db.FileFolders)),
            ("files", mapper.Project(db.StoredFiles)),
            ("contracts", db.Contracts.Select(item => new ContractDto(item.Id, item.Name, item.Vendor, item.Category, item.StartDate, item.EndDate, item.Value, item.Currency,
                item.AutoRenew, item.Notes, item.Starred, item.Status, item.DocumentName == null ? null : new(item.DocumentName, item.DocumentMimeType ?? "", item.DocumentSize ?? 0), item.SortIndex))),
            ("warranties", db.WarrantyItems.Select(item => new WarrantyItemDto(item.Id, item.Name, item.Vendor, item.SerialNumber, item.PurchaseDate, item.WarrantyEndDate,
                item.WarrantyType, item.ContactName, item.ContactPhone, item.ContactEmail, item.Notes, item.AssetId, item.Starred, item.Status,
                item.DocumentName == null ? null : new(item.DocumentName, item.DocumentMimeType ?? "", item.DocumentSize ?? 0), item.SortIndex))),
            ("private notes", db.PrivateNotes.Select(note => new { note.Id, note.Title, note.Content, note.UpdatedAt }))
        };

        foreach (var (name, query) in queries)
        {
            var translate = () => query.ToQueryString();
            translate.Should().NotThrow($"the {name} service query must be translatable by PostgreSQL");
            translate().Should().Contain("SELECT");
        }
    }
}
