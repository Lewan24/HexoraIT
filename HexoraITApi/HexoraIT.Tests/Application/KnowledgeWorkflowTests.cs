using HexoraITApi.Application;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace HexoraIT.Tests.Application;

public class KnowledgeWorkflowTests
{
    [Fact]
    public async Task IpChangeRequiresOneReviewAndConfirmationResetsTheManualDateWithoutChangingContent()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var asset = new Asset { OrganizationId = org.Id, Ip = "10.0.0.1", Name = "PC" };
        f.Db.Add(asset);
        await f.Db.SaveChangesAsync();
        var service = new KnowledgeService(f.Db, f.Mapper, f.UserContext);
        var assets = new AssetService(f.Db, f.Mapper, f.UserContext);
        var date = DateOnly.FromDateTime(DateTime.UtcNow);
        var settings = new ArticleSettings("IT", 90, date.AddDays(4), [], "");
        var article = Assert.IsType<KnowledgeArticleDto>((await service.CreateAsync(org.Id,
            new("Manual", "", "v1", [], [asset.Id], settings))).Value);
        Assert.Equal(date.AddDays(4), article.NextReview);
        foreach (var ip in new[] { "10.0.0.2", "10.0.0.3" })
            Assert.Equal(204, (await assets.UpdateAsync(asset.Id, new("PC", asset.Type, asset.Status, "", "", ip, [], "", null))).StatusCode);
        var flagged = Assert.IsType<KnowledgeArticleDto>((await service.GetByIdAsync(article.Id)).Value);
        Assert.True(flagged.RequiresReview);
        Assert.Equal(409, (await service.CommandAsync(article.Id, new("verify", article.ChangeToken), default)).StatusCode);
        Assert.Equal(204, (await service.CommandAsync(article.Id, new("verify", flagged.ChangeToken), default)).StatusCode);
        var saved = Assert.IsType<KnowledgeArticleDto>((await service.GetByIdAsync(article.Id)).Value);
        Assert.False(saved.RequiresReview);
        Assert.Equal(date.AddDays(90), saved.NextReview);
        Assert.Equal(article.Version, saved.Version);
        Assert.Equal(article.UpdatedAt, saved.UpdatedAt);
        Assert.Equal(2, await f.Db.Set<KnowledgeRecord>().CountAsync());
    }

    [Fact]
    public async Task DraftVisibilityAndImmutableProcedureReportSurvivePublicationAndRestore()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var service = new KnowledgeService(f.Db, f.Mapper, f.UserContext);
        var settings = new ArticleSettings("IT", null, null, [new("Check A", "Tom")], "Original", Draft: true);
        var item = Assert.IsType<KnowledgeArticleDto>((await service.CreateAsync(org.Id, new("A", "", "Old", [], [], settings))).Value);
        var id = item.Id;
        async Task<KnowledgeArticleDto> Read() => Assert.IsType<KnowledgeArticleDto>((await service.GetByIdAsync(id)).Value);
        async Task<int> Act(string action, Guid? record = null, int? step = null) =>
            (await service.CommandAsync(id, new(action, (await Read()).ChangeToken, record, step, "Reason"), default)).StatusCode;
        var membership = await f.Db.UserOrganizations.SingleAsync();
        membership.Role = OrgRole.ReadOnly;
        await f.Db.SaveChangesAsync();
        Assert.Equal(404, (await service.GetByIdAsync(id)).StatusCode);
        membership.Role = OrgRole.Owner;
        await f.Db.SaveChangesAsync();
        Assert.Equal(400, await Act("publish"));
        Assert.Equal(204, await Act("submit"));
        Assert.Equal(204, await Act("publish"));
        Assert.Equal(204, await Act("start"));
        var run = await f.Db.Set<KnowledgeRecord>().SingleAsync(r => r.Kind == "run");
        settings = settings with { ChangeToken = (await Read()).ChangeToken, Steps = [new("Check B")] };
        Assert.Equal(204, (await service.UpdateAsync(id, new("B", "", "New", [], [], settings))).StatusCode);
        Assert.Equal(204, await Act("submit"));
        Assert.Equal(204, await Act("publish"));
        Assert.Equal(204, await Act("confirm", run.Id, 0));
        Assert.Equal(409, await Act("confirm", run.Id, 0));
        var entries = Assert.IsType<List<ArticleRecordDto>>((await service.HistoryAsync(id, 1, default)).Value);
        var report = entries.Single(r => r.Kind == "run");
        Assert.Equal("Check A", report.Snapshot.Steps.Single().Instruction);
        Assert.Equal("", (await Read()).Steps!.Single().Responsible);
        Assert.Equal("Old", report.Snapshot.Content);
        Assert.Single(report.Confirmations);
        var before = await Read();
        Assert.Equal(204, await Act("restore", entries.Single(r => r.Version == 1).Id));
        var restored = await Read();
        Assert.Equal(before.Version + 1, restored.Version);
        Assert.Equal("Old", restored.Content);
        Assert.Equal("draft", restored.State);
        Assert.Equal(400, (await service.CreateAsync(org.Id, new("Bad", "", "", [], [], settings with { ReviewDays = 0 }))).StatusCode);
    }
}
