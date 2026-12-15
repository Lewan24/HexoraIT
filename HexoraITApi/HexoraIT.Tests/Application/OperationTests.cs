using System.Text.Json;
using HexoraITApi.Application.Operations;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using HexoraITApi.Api.App;
using HexoraITApi.Application.Documentation;
using Microsoft.AspNetCore.Http.HttpResults;

namespace HexoraIT.Tests.Application;

public sealed class OperationTests
{
    public static JsonElement Values(OperationSchema schema) => JsonSerializer.SerializeToElement(schema.Fields.ToDictionary(f => f.Key, f =>
        f.Type == "table" ? (object)new[] { f.Fields!.ToDictionary(c => c.Key, c => Sample(c)), f.Fields!.ToDictionary(c => c.Key, c => Sample(c)) } : Sample(f)));
    private static object Sample(OperationField f) => f.Pattern == "guid" ? "11111111-2222-3333-4444-555555555555" : f.Type switch { "select" or "radio" => f.Options![0], "multiselect" => new[] { f.Options![0] }, "integer" or "decimal" => 1, "boolean" or "checkbox" => false, "date" => "2026-11-23", "datetime" => "2026-11-23T10:00:00Z", "url" => "https://example.invalid/evidence", _ => "SYNTHETIC — zażółć gęślą jaźń" };

    [Fact]
    public void AllImplementedTemplatesValidateAndSupportRepeatingRows()
    {
        var expected = new[] { ('A', 30), ('B', 12), ('C', 14), ('D', 7), ('E', 15), ('F', 10) }
            .SelectMany(c => Enumerable.Range(1, c.Item2).Select(i => $"{c.Item1}{i:00}"));
        Assert.Equal(expected.Append("BASIC").OrderBy(key => key, StringComparer.Ordinal), OperationCatalog.All.Select(s => s.Key));
        foreach (var schema in OperationCatalog.All)
        {
            var parsed = OperationSchemas.Parse(OperationSchemas.Serialize(schema));
            Assert.Empty(OperationSchemas.Validate(parsed, Values(schema), true));
        }
        var fixturePath = Environment.GetEnvironmentVariable("HEXORA_OPERATIONS_UI_FIXTURE");
        if (!string.IsNullOrWhiteSpace(fixturePath)) File.WriteAllText(fixturePath, JsonSerializer.Serialize(OperationCatalog.All.Select(schema => new { schema, values = Values(schema) }), OperationSchemas.Json));
    }

    [Theory]
    [InlineData("{\"schemaVersion\":1,\"key\":\"A02\",\"eval\":\"process.exit()\"}")]
    [InlineData("{}")]
    public void MalformedOrExecutableDefinitionsAreRejected(string input) => Assert.ThrowsAny<Exception>(() => OperationSchemas.Parse(input));

    [Fact]
    public void OversizeDepthUnknownFieldsAndInvalidTypesAreRejected()
    {
        Assert.Throws<ArgumentException>(() => OperationSchemas.Parse(new string('x', 128001)));
        var schema = OperationCatalog.All.Single(s => s.Key == "A02");
        Assert.Throws<ArgumentException>(() => OperationSchemas.Parse(OperationSchemas.Serialize(schema with { Fields = [new("code", new("Code", "Kod"), "javascript")] })));
        Assert.Throws<ArgumentException>(() => OperationSchemas.Parse(OperationSchemas.Serialize(schema with { Fields = [new("rows", new("Rows", "Wiersze"), "table", Fields: [new("rows", new("Rows", "Wiersze"), "table", Fields: schema.Fields)])] })));
        Assert.NotEmpty(OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(new { domain = 5 }), false));
        Assert.NotEmpty(OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(new { unknown = "value" }), false));
        Assert.Empty(OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(new { }), false));
        Assert.NotEmpty(OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(new { }), true));
    }

    [Fact]
    public void RestoreSuccessRequiresBothVerificationResults()
    {
        var schema = OperationCatalog.All.Single(s => s.Key == "D02");
        var values = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(Values(schema))!;
        values["integrity"] = JsonSerializer.SerializeToElement("");
        values["functionality"] = JsonSerializer.SerializeToElement("");
        var errors = OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(values), true);
        Assert.Contains("integrity", errors.Keys); Assert.Contains("functionality", errors.Keys);
    }

    [Fact]
    public void TemporaryFirewallRulesRequireAnExpiryWhilePermanentRulesDoNot()
    {
        var schema = OperationCatalog.All.Single(s => s.Key == "A06");
        var values = System.Text.Json.Nodes.JsonNode.Parse(Values(schema).GetRawText())!.AsObject();
        var rows = values["rules"]!.AsArray();
        rows[0]!.AsObject().Remove("expires");
        Assert.Empty(OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(values), true));
        rows[0]!["temporary"] = true;
        Assert.Contains("rules.0.expires", OperationSchemas.Validate(schema, JsonSerializer.SerializeToElement(values), true).Keys);
    }

    [Fact]
    public async Task SeedIsIdempotentAndPublishedTemplatesAndHistoryCannotBeChanged()
    {
        using var f = new TestFixture();
        await OperationCatalog.SeedAsync(f.Db); await OperationCatalog.SeedAsync(f.Db);
        Assert.Equal(OperationCatalog.All.Count, await f.Db.OperationTemplates.CountAsync());
        var template = await f.Db.OperationTemplates.FirstAsync();
        template.SchemaJson = "{}";
        await Assert.ThrowsAsync<InvalidOperationException>(() => f.Db.SaveChangesAsync());
    }

    [Fact]
    public async Task ReadOnlyCannotCreateAndForeignAssetsAreRejected()
    {
        using var f = new TestFixture();
        var (actor, org) = f.SeedUserWithOrg(OrgRole.ReadOnly); await OperationCatalog.SeedAsync(f.Db);
        var service = new OperationService(f.Db, f.UserContext);
        var template = await f.Db.OperationTemplates.FirstAsync(t => t.Key == "A02");
        var input = new OperationInput(template.Id, "GPO", "", Values(OperationCatalog.All.Single(s => s.Key == "A02")));
        Assert.Equal(403, (await service.Create(org.Id, input, default)).StatusCode);
        var member = await f.Db.UserOrganizations.SingleAsync(m => m.UserId == actor.Id); member.Role = OrgRole.Member;
        var other = new Organization { Name = "Foreign" }; var asset = new Asset { OrganizationId = other.Id, Name = "Foreign asset" }; f.Db.AddRange(other, asset); await f.Db.SaveChangesAsync();
        Assert.Equal(400, (await service.Create(org.Id, input with { AssetId = asset.Id }, default)).StatusCode);
        Assert.Empty(await f.Db.OperationRecords.ToListAsync());
    }

    [Theory]
    [InlineData("Draft", "Submitted", "Normal", true)]
    [InlineData("Draft", "Closed", "Normal", false)]
    [InlineData("Closed", "In Progress", "Emergency", false)]
    [InlineData("Rejected", "Submitted", "Normal", false)]
    [InlineData("Draft", "In Progress", "Emergency", true)]
    [InlineData("Draft", "In Progress", "Normal", false)]
    public void TransitionMatrixIsClosed(string from, string to, string type, bool expected) => Assert.Equal(expected, OperationWorkflow.CanTransition(from, to, type, false));

    [Fact]
    public async Task EmergencyBypassRequiresReasonAndIndependentReviewBeforeClosure()
    {
        using var f = new TestFixture();
        var (requester, org) = f.SeedUserWithOrg(); await OperationCatalog.SeedAsync(f.Db);
        var template = await f.Db.OperationTemplates.SingleAsync(t => t.Key == "A02");
        var service = new OperationService(f.Db, f.UserContext);
        Assert.Equal(201, (await service.Create(org.Id, new(template.Id, "Emergency", "", Values(OperationCatalog.All.Single(s => s.Key == "A02")), ChangeType: "Emergency"), default)).StatusCode);
        var record = await f.Db.OperationRecords.SingleAsync();
        async Task<int> Act(string to, string reason = "") => (await service.Transition(org.Id, record.Id, new(record.RevisionToken, to, reason), default)).StatusCode;
        Assert.Equal(400, await Act("In Progress"));
        Assert.Equal(200, await Act("In Progress", "SYNTHETIC critical outage")); Assert.True(record.EmergencyBypassed);
        Assert.Equal(200, await Act("Verification", "Results checked"));
        Assert.Equal(200, await Act("Completed", "Recovered"));
        Assert.Equal(409, await Act("Closed", "Closure"));
        Assert.Equal(403, await Act("RetrospectiveReview", "Self review"));
        var reviewer = new User { Email = "reviewer@synthetic.invalid", PasswordHash = [1], PasswordSalt = [1] };
        f.Db.AddRange(reviewer, new UserOrganization { UserId = reviewer.Id, OrganizationId = org.Id, Role = OrgRole.Admin }); await f.Db.SaveChangesAsync();
        f.ActAs(reviewer.Id);
        Assert.Equal(200, await Act("RetrospectiveReview", "Independent retrospective review"));
        Assert.Equal(200, await Act("Closed", "Closure after review"));
        var activity = await f.Db.OperationActivities.ToListAsync();
        Assert.DoesNotContain(activity, a => a.EventType.Contains("critical outage"));
        var first = activity[0]; first.EventType = "tamper";
        await Assert.ThrowsAsync<InvalidOperationException>(() => f.Db.SaveChangesAsync());
    }

    [Theory]
    [InlineData("A06")]
    [InlineData("D02")]
    public async Task AdditionalTemplatesSupportPersistentLifecycleWithRestoreValidation(string key)
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg(); await OperationCatalog.SeedAsync(f.Db);
        var template = await f.Db.OperationTemplates.SingleAsync(t => t.Key == key);
        var schema = OperationCatalog.All.Single(t => t.Key == key);
        var service = new OperationService(f.Db, f.UserContext);
        Assert.Equal(201, (await service.Create(org.Id, new(template.Id, "Synthetic " + key, "", Values(schema)), default)).StatusCode);
        var record = await f.Db.OperationRecords.SingleAsync();
        var detail = Assert.IsType<OperationDetail>((await service.Detail(org.Id, record.Id, default)).Value);
        Assert.Equal(key, detail.Schema.Key);
        Assert.Equal(200, (await service.Transition(org.Id, record.Id, new(record.RevisionToken, "Submitted"), default)).StatusCode);
        if (key == "D02") Assert.Equal(200, (await service.Transition(org.Id, record.Id, new(record.RevisionToken, "Closed", "Verified synthetic restore"), default)).StatusCode);
        else Assert.Equal(200, (await service.Transition(org.Id, record.Id, new(record.RevisionToken, "Awaiting Approval"), default)).StatusCode);
    }

    [Fact]
    public async Task SoloAdministratorCanRecordCompletedChangeThenCorrectItWithAnAuditTrail()
    {
        using var f = new TestFixture();
        var (actor, org) = f.SeedUserWithOrg();
        await OperationCatalog.SeedAsync(f.Db);
        var template = await f.Db.OperationTemplates.SingleAsync(t => t.Key == "A19");
        var service = new OperationService(f.Db, f.UserContext);
        var input = new OperationInput(template.Id, "Original IP change", "", Values(OperationCatalog.All.Single(s => s.Key == template.Key)),
            StatusOnSave: "Completed", StatusNotes: "Service reachable at the new address.");

        Assert.Equal(400, (await service.Create(org.Id, input with { Values = JsonSerializer.SerializeToElement(new { }) }, default)).StatusCode);
        Assert.Empty(await f.Db.OperationRecords.ToListAsync());
        Assert.Equal(201, (await service.Create(org.Id, input, default)).StatusCode);
        var record = await f.Db.OperationRecords.SingleAsync();
        Assert.Equal("Completed", record.Status);
        var originalToken = record.RevisionToken;
        var correction = input with { Title = "Corrected IP change", StatusOnSave = null, StatusNotes = null, RevisionToken = originalToken };
        Assert.Equal(409, (await service.Update(org.Id, record.Id, correction, default)).StatusCode);
        correction = correction with { CorrectionSummary = "Corrected the title", CorrectionReason = "The original asset name was misspelled." };
        Assert.Equal(200, (await service.Update(org.Id, record.Id, correction, default)).StatusCode);
        Assert.Equal(409, (await service.Update(org.Id, record.Id, correction, default)).StatusCode);

        var detail = Assert.IsType<OperationDetail>((await service.Detail(org.Id, record.Id, default)).Value);
        Assert.Equal("Completed", detail.Record.Status);
        Assert.Equal("Corrected IP change", detail.Record.Title);
        Assert.True(detail.CanCorrect);
        Assert.Contains(detail.Activity, a => a.EventType == "RecordedDirectly" && a.ActorId == actor.Id && a.ToStatus == "Completed");
        Assert.Contains(detail.Activity, a => a.EventType == "Corrected" && a.ActorId == actor.Id && a.ToStatus == "Completed");
        var revisions = await f.Db.OperationRevisions.ToDictionaryAsync(v => v.RevisionToken);
        Assert.Contains("Original IP change", revisions[originalToken].SnapshotJson);
        Assert.Contains(correction.CorrectionSummary!, revisions[record.RevisionToken].SnapshotJson);
        Assert.Contains(correction.CorrectionReason!, revisions[record.RevisionToken].SnapshotJson);
    }

    [Fact]
    public async Task TeamCanSubmitInOneSaveAndRejectThroughTheExistingWorkflow()
    {
        using var f = new TestFixture();
        var (_, org) = f.SeedUserWithOrg();
        var approver = new User { Email = "reviewer@synthetic.invalid", PasswordHash = [1], PasswordSalt = [1] };
        f.Db.AddRange(approver, new UserOrganization { OrganizationId = org.Id, UserId = approver.Id, Role = OrgRole.Admin });
        await f.Db.SaveChangesAsync();
        await OperationCatalog.SeedAsync(f.Db);
        var template = await f.Db.OperationTemplates.SingleAsync(t => t.Key == "A20");
        var service = new OperationService(f.Db, f.UserContext);
        var draft = new OperationInput(template.Id, "New service", "", Values(OperationCatalog.All.Single(s => s.Key == template.Key)));
        Assert.Equal(403, (await service.Create(org.Id, draft with { StatusOnSave = "Approved", StatusNotes = "Ready." }, default)).StatusCode);
        Assert.Equal(201, (await service.Create(org.Id, draft, default)).StatusCode);
        var record = await f.Db.OperationRecords.SingleAsync();
        Assert.Equal("Draft", record.Status);
        Assert.Equal(200, (await service.Update(org.Id, record.Id, draft with { StatusOnSave = "Submitted", RevisionToken = record.RevisionToken }, default)).StatusCode);
        Assert.Equal("Submitted", record.Status);
        f.ActAs(approver.Id);
        Assert.Equal(200, (await service.Transition(org.Id, record.Id, new(record.RevisionToken, "Awaiting Approval"), default)).StatusCode);
        Assert.Equal(200, (await service.Transition(org.Id, record.Id, new(record.RevisionToken, "Rejected", "Missing monitoring coverage."), default)).StatusCode);
        Assert.Equal("Rejected", record.Status);
    }

    [Fact]
    public async Task EveryCatalogTemplateCanBeCreatedSubmittedAndClosedUsingItsDeclaredLifecycle()
    {
        using var f = new TestFixture();
        var (requester, org) = f.SeedUserWithOrg();
        var approver = new User { Email = "catalog-approver@synthetic.invalid", PasswordHash = [1], PasswordSalt = [1] };
        f.Db.AddRange(approver, new UserOrganization { OrganizationId = org.Id, UserId = approver.Id, Role = OrgRole.Admin });
        await f.Db.SaveChangesAsync(); await OperationCatalog.SeedAsync(f.Db);
        var templates = await f.Db.OperationTemplates.ToDictionaryAsync(t => t.Key);
        var service = new OperationService(f.Db, f.UserContext);
        foreach (var schema in OperationCatalog.All)
        {
            f.ActAs(requester.Id);
            var result = await service.Create(org.Id, new(templates[schema.Key].Id, "SYNTHETIC " + schema.Key, "", Values(schema)), default);
            Assert.True(result.StatusCode == 201, $"{schema.Key}: {result.Value}");
            var record = await f.Db.OperationRecords.SingleAsync(r => r.TemplateVersionId == templates[schema.Key].Id);
            async Task Act(string target)
            {
                var action = await service.Transition(org.Id, record.Id, new(record.RevisionToken, target, "Synthetic verification / decision"), default);
                Assert.True(action.StatusCode == 200, $"{schema.Key} {record.Status} → {target}: {action.StatusCode} {action.Value}");
            }
            await Act("Submitted");
            if (schema.RequiresApproval && OperationCatalog.IsRecord(schema))
            {
                var pending = Assert.IsType<OperationList>((await service.List(org.Id, null, null, null, null, null, null, null, null, null, null, null, 1, 100, default, true)).Value);
                Assert.Contains(pending.Items, r => r.Id == record.Id);
            }
            if (!OperationCatalog.IsRecord(schema)) { await Act("Awaiting Approval"); f.ActAs(approver.Id); await Act("Approved"); f.ActAs(requester.Id); await Act("In Progress"); await Act("Verification"); await Act("Completed"); }
            else if (schema.RequiresApproval) { f.ActAs(approver.Id); await Act("Approved"); }
            await Act("Closed"); Assert.Equal("Closed", record.Status);
            if (new[] { "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A13", "B03", "B04", "B05", "C01", "C02", "C03", "C04", "D01", "D02", "D03", "E01", "F07" }.Contains(schema.Key))
            {
                var pdf = Assert.IsType<FileContentHttpResult>(await OperationEndpoints.Export(org.Id, record.Id, "pl", service, f.Db, new DocumentationPdfRenderer(), default, f.UserContext));
                Assert.True(pdf.FileContents.Span[..5].SequenceEqual("%PDF-"u8));
            }
        }
    }
}
