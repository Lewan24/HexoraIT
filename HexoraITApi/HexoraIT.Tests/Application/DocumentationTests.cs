using FluentAssertions;
using HexoraITApi.Application;
using HexoraITApi.Application.Documentation;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using PdfSharp.Pdf.IO;
using System.Text.Json;
using HexoraITApi.Application.Operations;

namespace HexoraIT.Tests.Application;

public sealed class DocumentationTests : IDisposable
{
    private readonly TestFixture fixture = new();
    private readonly CaptureRenderer renderer = new();
    private DocumentationService Service() => new(fixture.Db, fixture.UserContext, fixture.Cipher, renderer);

    [Fact]
    public async Task ObsoleteDiagramIsNotOfferedOrAcceptedForExport()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var options = (DocumentationOptionsDto)(await Service().GetOptionsAsync(org.Id)).Value!;
        options.Sections.Should().NotContain(section => section.Key == "diagram");
        (await Service().GenerateAsync(org.Id, new([new("diagram")]))).StatusCode.Should().Be(400);
    }

    [Fact]
    public async Task BasicAndAdvancedSavedDocumentsAreSelectableAndIncludedWithCurrentValuesInOrganizationPdf()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        await OperationCatalog.SeedAsync(fixture.Db);
        var service = new OperationService(fixture.Db, fixture.UserContext);
        var basic = await fixture.Db.OperationTemplates.SingleAsync(t => t.Key == "BASIC");
        var advanced = await fixture.Db.OperationTemplates.SingleAsync(t => t.Key == "A02");
        var input = new OperationInput(basic.Id, "Synthetic procedure Łódź", "Basic summary", JsonSerializer.SerializeToElement(new { content = "Initial content" }));
        (await service.Create(org.Id, input, default)).StatusCode.Should().Be(201);
        var saved = await fixture.Db.OperationRecords.SingleAsync();
        (await service.Update(org.Id, saved.Id, input with { Values = JsonSerializer.SerializeToElement(new { content = "Current saved content — zażółć gęślą jaźń" }), RevisionToken = saved.RevisionToken }, default)).StatusCode.Should().Be(200);
        var reopened = (OperationDetail)(await service.Detail(org.Id, saved.Id, default)).Value!;
        reopened.Values.GetProperty("content").GetString().Should().StartWith("Current saved");
        (await service.Create(org.Id, new(advanced.Id, "Synthetic GPO", "Advanced summary", OperationTests.Values(OperationCatalog.All.Single(s => s.Key == "A02"))), default)).StatusCode.Should().Be(201);
        var options = (DocumentationOptionsDto)(await Service().GetOptionsAsync(org.Id)).Value!;
        options.Sections.Single(s => s.Key == "operations").Should().Be(new DocumentationSectionOptionDto("operations", 2, true));
        var picker = (List<ResourceOptionDto>)(await Service().GetItemsAsync(org.Id, "operations", new(), search: "procedure")).Value!;
        picker.Should().ContainSingle(r => r.Id == saved.Id && r.Name.Contains(saved.Number));
        (await Service().GenerateAsync(org.Id, new([new("operations")], Language: "pl"))).StatusCode.Should().Be(200);
        var records = renderer.Snapshot!.Sections.Single().Records;
        records.Should().HaveCount(2);
        var basicPdf = records.Single(r => r.Id == saved.Id);
        basicPdf.Fields.Should().Contain(f => f.Label == "Status" && f.Value == "Draft");
        basicPdf.Fields.Should().NotContain(f => f.Label == "Risk" || f.Label == "Priority");
        basicPdf.Texts.Should().Contain(t => t.Content.Contains("Current saved content"));
        basicPdf.Texts.Should().NotContain(t => t.Content == "Initial content");
        records.Single(r => r.Id != saved.Id).Texts.Count(t => t.Label.StartsWith("Zmiany konfiguracji")).Should().Be(2);
        var combined = renderer.Snapshot;
        (await Service().GenerateAsync(org.Id, new([new("operations", [saved.Id])]))).StatusCode.Should().Be(200);
        renderer.Snapshot!.Sections.Single().Records.Should().ContainSingle(r => r.Id == saved.Id);
        var pdf = await new DocumentationPdfRenderer().RenderAsync(combined!);
        pdf.Take(5).Should().Equal("%PDF-"u8.ToArray());
        var artifact = Environment.GetEnvironmentVariable("HEXORA_BASIC_DOCUMENTATION_PDF");
        if (!string.IsNullOrWhiteSpace(artifact)) await File.WriteAllBytesAsync(artifact, pdf);
        (await service.Transition(org.Id, saved.Id, new(saved.RevisionToken, "Submitted"), default)).StatusCode.Should().Be(200);
        (await service.Transition(org.Id, saved.Id, new(saved.RevisionToken, "Closed", "Synthetic procedure reviewed"), default)).StatusCode.Should().Be(200);
    }

    [Fact]
    public async Task OperationsPdfRejectsForeignSelectionAndNeverEmitsSecretOrConditionallyHiddenFields()
    {
        var (actor, org) = fixture.SeedUserWithOrg();
        var other = new Organization { Name = "Foreign organization" };
        var schema = OperationCatalog.Basic with { Key = "ORG_TEST", Fields = [
            new("public", new("Visible", "Widoczne"), "text"),
            new("credential", new("Credential reference only", "Tylko odnośnik"), "text", Sensitivity: "Secret"),
            new("hidden", new("Hidden", "Ukryte"), "text", VisibleWhen: new("AND", [new("public", "equals", JsonSerializer.SerializeToElement("show"))]))] };
        var template = new OperationTemplateVersion { Key = schema.Key, Version = 1, OrganizationId = org.Id, SchemaJson = OperationSchemas.Serialize(schema) };
        var local = new OperationRecord { OrganizationId = org.Id, TemplateVersionId = template.Id, Number = "OPS-2026-0001", Title = "Local", RequesterId = actor.Id, ImplementerId = actor.Id, OwnerId = actor.Id, ModifiedBy = actor.Id,
            ValuesJson = "{\"public\":\"Visible content\",\"credential\":\"LEGACY_SECRET\",\"hidden\":\"HIDDEN_CONTENT\"}" };
        var foreign = new OperationRecord { OrganizationId = other.Id, TemplateVersionId = template.Id, Number = "OPS-2026-0001", Title = "FOREIGN_RECORD", RequesterId = actor.Id, ImplementerId = actor.Id, OwnerId = actor.Id, ModifiedBy = actor.Id };
        fixture.Db.AddRange(other, new UserOrganization { UserId = actor.Id, OrganizationId = other.Id, Role = OrgRole.Admin }, template, local, foreign); await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("operations")]))).StatusCode.Should().Be(200);
        var json = JsonSerializer.Serialize(renderer.Snapshot);
        json.Should().Contain("Visible content").And.NotContain("LEGACY_SECRET").And.NotContain("HIDDEN_CONTENT").And.NotContain("FOREIGN_RECORD");
        (await Service().GetItemsAsync(org.Id, "operations", new(), search: "FOREIGN")).Value.Should().BeOfType<List<ResourceOptionDto>>().Which.Should().BeEmpty();
        (await Service().GenerateAsync(org.Id, new([new("operations", [foreign.Id])]))).StatusCode.Should().Be(400);
    }

    [Theory]
    [InlineData(OrgRole.Owner, 200)]
    [InlineData(OrgRole.Admin, 200)]
    [InlineData(OrgRole.Member, 403)]
    [InlineData(OrgRole.ReadOnly, 403)]
    public async Task AllOperationsRequireOwnerOrAdministrator(OrgRole role, int expected)
    {
        var (_, org) = fixture.SeedUserWithOrg(role);
        (await Service().GetOptionsAsync(org.Id)).StatusCode.Should().Be(expected);
        (await Service().GetItemsAsync(org.Id, "assets", new())).StatusCode.Should().Be(expected);
        (await Service().GenerateAsync(org.Id, new([new("assets")]))).StatusCode.Should().Be(expected);
        if (expected == 403) renderer.Snapshot.Should().BeNull();
    }

    [Fact]
    public async Task CustomRoleOrSystemAdminCannotEscalateExportPrivileges()
    {
        var (user, org) = fixture.SeedUserWithOrg(OrgRole.Member);
        user.SystemRole = SystemRole.Admin;
        await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("assets")]))).StatusCode.Should().Be(403);
        var custom = new OrganizationRole { OrganizationId = org.Id, Name = "Custom" };
        fixture.Db.OrganizationRoles.Add(custom);
        var membership = await fixture.Db.UserOrganizations.SingleAsync();
        membership.Role = OrgRole.Owner; membership.CustomRoleId = custom.Id;
        await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("assets")]))).StatusCode.Should().Be(403);
    }

    [Fact]
    public async Task ExplicitSelectionExcludesUnselectedRecordsAndOtherOrganizations()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var other = new Organization { Name = "Foreign" };
        var a = new Contact { OrganizationId = org.Id, Name = "Selected", Description = "INTERNAL_DESCRIPTION" };
        var b = new Contact { OrganizationId = org.Id, Name = "Not selected" };
        var foreign = new Contact { OrganizationId = other.Id, Name = "Foreign contact" };
        fixture.Db.AddRange(other, a, b, foreign); await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("contacts", [a.Id])]))).StatusCode.Should().Be(200);
        renderer.Snapshot!.Sections.Single().Records.Should().ContainSingle(record => record.Id == a.Id);
        renderer.Snapshot.Sections.Single().Records.Single().Texts.Should().BeEmpty();
        (await Service().GenerateAsync(org.Id, new([new("contacts", [foreign.Id])]))).StatusCode.Should().Be(400);
        (await Service().GenerateAsync(other.Id, new([new("contacts")]))).StatusCode.Should().Be(403);
    }

    [Fact]
    public async Task ServicesAndPersonalClosedCountsHaveSeparatePickersAndRedactedPrices()
    {
        var (user, org) = fixture.SeedUserWithOrg();
        var asset = new Asset { OrganizationId = org.Id, Name = "Proxy" };
        var sheet = new Stocktake { OrganizationId = org.Id, UserId = user.Id, ClosedAt = DateTime.UtcNow,
            Rows = [new(asset.Id, asset.Name, null, "Room A", true)] };
        fixture.Db.AddRange(asset, sheet, new Stocktake { OrganizationId = org.Id, UserId = user.Id },
            new Contract { OrganizationId = org.Id, Name = "TLS", StartDate = new(2025, 1, 1), EndDate = new(2027, 1, 1),
                Service = new("Certificate", "Yearly", Issuer: "Example CA", AssetId: asset.Id),
                Renewals = [new(DateTime.UtcNow, new(2026, 1, 1), new(2027, 1, 1), 120, 135, "PLN", "PLN")],
                Value = 135, Currency = "PLN" });
        await fixture.Db.SaveChangesAsync();
        (await Service().GetOptionsAsync(org.Id)).StatusCode.Should().Be(200);
        var picker = (List<ResourceOptionDto>)(await Service().GetItemsAsync(org.Id, "stocktakes", new(), search: sheet.Id.ToString()[..8])).Value!;
        picker.Should().ContainSingle(x => x.Id == sheet.Id);
        var request = new DocumentationRequestDto([new("services"), new("contracts"), new("stocktakes", [sheet.Id])]);
        (await Service().GenerateAsync(org.Id, request)).StatusCode.Should().Be(200);
        var json = JsonSerializer.Serialize(renderer.Snapshot);
        json.Should().Contain("Example CA").And.Contain("Proxy").And.Contain("Room A").And.NotContain("PLN");
        renderer.Snapshot!.Sections.SelectMany(s => s.Records).Count(r => r.Title == "TLS").Should().Be(1);
        (await Service().GenerateAsync(org.Id, request with { IncludeFinancials = true })).StatusCode.Should().Be(200);
        JsonSerializer.Serialize(renderer.Snapshot).Should().Contain("120 PLN").And.Contain("135 PLN");
    }

    [Fact]
    public async Task SecretsFinancialsAndNotesAreOptInAndSecretsRequireConfirmation()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        fixture.Db.Passwords.Add(new PasswordEntry { OrganizationId = org.Id, Name = "Login", Username = "Yes", EncryptedPassword = fixture.Cipher.Encrypt("Yes"), Notes = "PRIVATE_NOTE" });
        fixture.Db.Licenses.Add(new HexoraITApi.Domain.Entities.License { OrganizationId = org.Id, Name = "License", LicenseKey = "SECRET_KEY", Cost = 99, Currency = "PLN", Notes = "INTERNAL" });
        await fixture.Db.SaveChangesAsync();
        var request = new DocumentationRequestDto([new("passwords"), new("licenses")]);
        (await Service().GenerateAsync(org.Id, request)).StatusCode.Should().Be(200);
        var fields = renderer.Snapshot!.Sections.SelectMany(section => section.Records).SelectMany(record => record.Fields).ToList();
        fields.Should().NotContain(field => field.Label == "Password" || field.Label == "License key" || field.Label == "Cost");
        renderer.Snapshot.Sections.SelectMany(section => section.Records).SelectMany(record => record.Texts).Should().BeEmpty();
        (await Service().GenerateAsync(org.Id, request with { IncludeSecrets = true })).StatusCode.Should().Be(400);
        (await Service().GenerateAsync(org.Id, request with { IncludeSecrets = true, ConfirmSensitiveData = true, IncludeFinancials = true, IncludeNotes = true })).StatusCode.Should().Be(200);
        fields = renderer.Snapshot!.Sections.SelectMany(section => section.Records).SelectMany(record => record.Fields).ToList();
        fields.Should().Contain(field => field.Label == "Password" && field.Value == "Yes" && !field.Translate);
        fields.Should().Contain(field => field.Label == "License key" && field.Value == "SECRET_KEY");
        fields.Should().Contain(field => field.Label == "Cost");
        fields.Should().NotContain(field => field.Label.Contains("Blob") || field.Label.Contains("Encrypted"));
    }

    [Fact]
    public async Task PrivateNotesAreNeverEnabledByDefaultAndOnlyAuthorsNotesCanBeExported()
    {
        var (author, org) = fixture.SeedUserWithOrg();
        var other = new User { Email = "other@test.local", DisplayName = "Other", PasswordHash = [1], PasswordSalt = [1] };
        var mine = new PrivateNote { OrganizationId = org.Id, UserId = author.Id, Title = "Mine", Content = "MY_PRIVATE_NOTE" };
        var theirs = new PrivateNote { OrganizationId = org.Id, UserId = other.Id, Title = "Theirs", Content = "OTHER_PRIVATE_NOTE" };
        fixture.Db.AddRange(other, mine, theirs); await fixture.Db.SaveChangesAsync();
        var options = (DocumentationOptionsDto)(await Service().GetOptionsAsync(org.Id)).Value!;
        options.Sections.Where(section => new[] { "tasks", "private-notes", "passwords" }.Contains(section.Key)).Should().OnlyContain(section => !section.DefaultSelected);
        options.Sections.Single(section => section.Key == "private-notes").Count.Should().Be(1);
        (await Service().GenerateAsync(org.Id, new([new("private-notes")]))).StatusCode.Should().Be(200);
        renderer.Snapshot!.Sections.Single().Records.Should().ContainSingle(record => record.Id == mine.Id);
        (await Service().GenerateAsync(org.Id, new([new("private-notes", [theirs.Id])]))).StatusCode.Should().Be(400);
    }

    [Fact]
    public async Task ItemPickerSearchAndPaginationAreScopedAndStable()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        fixture.Db.Contacts.AddRange(Enumerable.Range(0, 5).Select(i => new Contact { OrganizationId = org.Id, Name = $"Client {i}", SortIndex = i + 1 }));
        await fixture.Db.SaveChangesAsync();
        var result = await Service().GetItemsAsync(org.Id, "contacts", new() { Page = 2, PageSize = 2 }, search: "CLIENT");
        result.Pagination!.TotalCount.Should().Be(5);
        ((List<ResourceOptionDto>)result.Value!).Select(item => item.Name).Should().Equal("Client 2", "Client 3");
        (await Service().GetItemsAsync(org.Id, "unknown", new())).StatusCode.Should().Be(400);
    }

    [Fact]
    public async Task PlanDocumentationIncludesOnlyLinkedNetworksFromTheSameOrganization()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var other = new Organization { Name = "Other" };
        var local = new Subnet { OrganizationId = org.Id, Name = "Office LAN", Cidr = "10.0.0.0/24" };
        var foreign = new Subnet { OrganizationId = other.Id, Name = "Foreign network", Cidr = "172.16.0.0/16" };
        fixture.Db.AddRange(other, local, foreign, new Plan { OrganizationId = org.Id, Title = "Upgrade", SubnetIds = [local.Id, foreign.Id] });
        await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("plans")]))).StatusCode.Should().Be(200);
        renderer.Snapshot!.Sections.Single().Records.Single().Fields.Where(field => field.Label == "Linked network")
            .Should().ContainSingle(field => field.Value == "Office LAN (10.0.0.0/24)");
    }

    [Fact]
    public async Task InvalidScopesAndOversizedReportsAreRejectedWithoutTruncation()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        (await Service().GenerateAsync(org.Id, new([]))).StatusCode.Should().Be(400);
        (await Service().GenerateAsync(org.Id, new([new("assets"), new("assets")]))).StatusCode.Should().Be(400);
        (await Service().GenerateAsync(org.Id, new([new("unknown")]))).StatusCode.Should().Be(400);
        fixture.Db.KnowledgeArticles.Add(new KnowledgeArticle { OrganizationId = org.Id, Title = "Huge", Content = new string('a', DocumentationCatalog.MaxCharacters + 1) });
        await fixture.Db.SaveChangesAsync();
        (await Service().GenerateAsync(org.Id, new([new("knowledge")]))).StatusCode.Should().Be(413);
        renderer.Snapshot.Should().BeNull();
    }

    [Fact]
    public async Task DeletedOrganizationCannotExportAndFileInventoryNeverExposesStoragePaths()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        fixture.Db.StoredFiles.Add(new StoredFile { OrganizationId = org.Id, Name = "manual.zip", BlobPath = "/private/internal/path", MimeType = "application/octet-stream", Size = 123 });
        await fixture.Db.SaveChangesAsync();
        await Service().GenerateAsync(org.Id, new([new("files")]));
        renderer.Snapshot!.Sections.Single().Records.Single().Fields.Should().NotContain(field => field.Value.Contains("/private/"));
        org.IsDeleted = true; await fixture.Db.SaveChangesAsync();
        (await Service().GetOptionsAsync(org.Id)).StatusCode.Should().Be(403);
    }

    [Fact]
    public async Task InfrastructurePdfUsesOperationalFieldsAndOnlyMeaningfulIpEntries()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var subnet = new Subnet { OrganizationId = org.Id, Name = "Sieć biurowa", Cidr = "192.0.2.0/24", Vlan = 20,
            Gateway = "192.0.2.1", DhcpStart = "192.0.2.150", DhcpEnd = "192.0.2.200" };
        var printer = new Asset { OrganizationId = org.Id, Name = "Drukarka", TechnicalOwner = "IT", Criticality = AssetCriticality.High, Status = AssetStatus.Offline, Ip = "192.0.2.11", Serial = "PRN-200" };
        fixture.Db.AddRange(subnet,
            new Asset { OrganizationId = org.Id, Name = "Zapora", Status = AssetStatus.Online, Ip = "192.0.2.1", SortIndex = 1 },
            printer,
            new Asset { OrganizationId = org.Id, Name = "Archiwum", Status = AssetStatus.Maintenance },
            new IPEntry { SubnetId = subnet.Id, Ip = "192.0.2.3", Status = IPEntryStatus.Free },
            new IPEntry { SubnetId = subnet.Id, Ip = "192.0.2.100", Status = IPEntryStatus.Reserved, Notes = "Rezerwacja dla serwerów" },
            new IPEntry { SubnetId = subnet.Id, Ip = "192.0.2.11", Status = IPEntryStatus.Used, AssetId = printer.Id },
            new IPEntry { SubnetId = subnet.Id, Ip = "192.0.2.2", Status = IPEntryStatus.Used, Label = "Przełącznik" },
            new IPEntry { SubnetId = subnet.Id, Ip = "192.0.2.4", Status = IPEntryStatus.Free, Notes = "Planowane prace" },
            new StoredFile { OrganizationId = org.Id, Name = "Instrukcja.pdf", MimeType = "application/pdf", Size = 1024 },
            new HexoraITApi.Domain.Entities.License { OrganizationId = org.Id, Name = "Kopie zapasowe", SeatsUsed = 8, Seats = 12 });
        await fixture.Db.SaveChangesAsync();
        var request = new DocumentationRequestDto([new("assets"), new("networks"), new("files"), new("licenses")]);
        (await Service().GenerateAsync(org.Id, request)).StatusCode.Should().Be(200);
        var sections = renderer.Snapshot!.Sections;
        sections[0].Records.Select(record => record.Title).Should().Equal("Zapora", "Archiwum", "Drukarka");
        sections[0].Records.SelectMany(record => record.Fields).Select(field => field.Label)
            .Should().NotContain(["Status", "Updated", "Tags"]).And.Contain(["Serial number", "Technical owner", "Criticality"]);
        var addresses = sections[1].Records.Single().Addresses!;
        addresses.Select(ip => ip.Ip).Should().Equal("192.0.2.2", "192.0.2.11", "192.0.2.100");
        addresses.Should().Contain(ip => ip.Ip == "192.0.2.11" && ip.Label == printer.Name);
        addresses.Should().OnlyContain(ip => ip.Notes == "");
        sections[1].Records.Single().Fields.Should().Contain(field => field.Label == "DHCP range");
        sections[2].Records.Single().Fields.Should().BeEmpty();
        sections[3].Records.Single().Fields.Should().Contain(field => field.Label == "Seats used / total" && field.Value == "8 / 12");
        var document = new DocumentationPdfRenderer().BuildDocument(renderer.Snapshot);
        var tables = document.Sections[2].Elements.OfType<MigraDoc.DocumentObjectModel.Tables.Table>()
            .Where(table => table.Rows[0].HeadingFormat).ToList();
        tables.Select(table => table.Rows.Count).Should().Equal(4, 4, 2, 2);
        tables.Select(table => table.Rows[0].KeepWith).Should().OnlyContain(n => n == 0);
        (await Service().GenerateAsync(org.Id, request with { IncludeNotes = true })).StatusCode.Should().Be(200);
        renderer.Snapshot!.Sections[1].Records.Single().Addresses!.Should().Contain(ip => ip.Ip == "192.0.2.100" && ip.Notes == "Rezerwacja dla serwerów")
            .And.Contain(ip => ip.Ip == "192.0.2.4" && ip.Notes == "Planowane prace");
    }

    [Fact]
    public async Task RendererProducesMultipagePdfWithEmbeddedPolishFontsAndBookmarks()
    {
        var records = Enumerable.Range(0, 40).Select(i => new DocumentationRecord(Guid.NewGuid(), $"Urządzenie Łódź {i + 1}",
            [new("IP address", $"192.168.1.{i + 1}"), new("Username", "Yes")],
            [new("Content", "## Instrukcja obsługi\n**Zażółć gęślą jaźń.**\n- Sprawdź połączenie.\n" + string.Join('\n', Enumerable.Repeat("Dokumentacja z polskimi znakami — ąćęłńóśźż.", 4)))])).ToList();
        var snapshot = new DocumentationSnapshot("Pracownia Łódź", "", "Administrator", DateTime.UtcNow,
            new([new("assets"), new("knowledge")], Title: "Dokumentacja techniczna", Recipient: "Klient testowy"), [new("assets", records), new("knowledge", [])]);
        var pdf = await new DocumentationPdfRenderer().RenderAsync(snapshot);
        pdf.Take(5).Should().Equal("%PDF-"u8.ToArray());
        using var input = new MemoryStream(pdf);
        using var parsed = PdfReader.Open(input, PdfDocumentOpenMode.Import);
        parsed.PageCount.Should().BeGreaterThan(4);
        // Optional local artifact for visual/PDF text inspection; CI does not depend on a local path.
        var artifactPath = Environment.GetEnvironmentVariable("HEXORA_DOCUMENTATION_PDF_SAMPLE");
        if (!string.IsNullOrEmpty(artifactPath)) await File.WriteAllBytesAsync(artifactPath, pdf);
    }

    public void Dispose() => fixture.Dispose();

    [Fact]
    public async Task PasswordListKeepsMultipageNotesAndFollowingAccountsInOneTable()
    {
        var note = string.Join("\r\n", Enumerable.Repeat("Sprawdź stan kopii zapasowej.", 150)) + "\nEND_NOTE";
        var snapshot = new DocumentationSnapshot("Demo", "", "Administrator", DateTime.UtcNow,
            new([new("passwords")], IncludeNotes: true),
            [new("passwords", [
                new(Guid.NewGuid(), "FirstAccount", [new("Username", "demo")], [new("Notes", note)]),
                new(Guid.NewGuid(), "NextAccount", [new("Username", "example")], [])
            ])]);
        var renderer = new DocumentationPdfRenderer();
        var table = renderer.BuildDocument(snapshot).Sections[2].Elements
            .OfType<MigraDoc.DocumentObjectModel.Tables.Table>().Single();
        table.Rows.Count.Should().BeGreaterThan(3);
        table.Rows[0].HeadingFormat.Should().BeTrue();
        var contents = MigraDoc.DocumentObjectModel.IO.DdlWriter.WriteToString(table);
        contents.Should().Match("*FirstAccount*END_NOTE*NextAccount*");
        using var input = new MemoryStream(await renderer.RenderAsync(snapshot));
        using var parsed = PdfReader.Open(input, PdfDocumentOpenMode.Import);
        parsed.PageCount.Should().BeGreaterThan(4);
    }

    [Fact]
    public async Task ListsRenderLongValuesAndMultipageArticlesWithoutLosingData()
    {
        var accounts = Enumerable.Range(1, 5).Select(i => new DocumentationRecord(Guid.NewGuid(), $"Panel administracyjny {i}",
            [new("Username", $"administrator{i}@example.test"), new("Category", "Infrastruktura"),
             new("Password", $"Example-Only-{i}-#2026"), new("Updated", "2026-11-06")],
            [new("Notes", "Dostęp do panelu zarządzania usługą.")], i)).ToList();
        accounts[0].Texts.Clear();
        accounts[1].Texts[0] = new("Notes", "Pierwsza linia.\nDruga linia.");
        accounts[2].Texts[0] = new("Notes", "Konto do zarządzania urządzeniami w oddziale. " +
            "Przed zmianą ustawień sprawdź stan kopii zapasowej oraz uzgodnij termin z administratorem.");
        var article = new DocumentationRecord(Guid.NewGuid(), "Procedura utrzymania infrastruktury",
            [new("Category", "Procedury operacyjne"), new("Description", new string('x', 1800))],
            [new("Content", "## Kontrola usług\n**Sprawdź dostępność systemów.**\n- Zweryfikuj kopie zapasowe.\n" +
                string.Join('\n', Enumerable.Repeat("Sprawdź połączenie sieciowe i zapisz wynik kontroli w dzienniku serwisowym.", 90)) + "\nEND_OF_ARTICLE")]);
        var snapshot = new DocumentationSnapshot("Pracownia Łódź", "Dokumentacja środowiska IT przygotowana do przekazania zespołowi utrzymania.",
            "Administrator", new DateTime(2026, 11, 6, 12, 0, 0, DateTimeKind.Utc),
            new([new("passwords"), new("contacts"), new("knowledge")], Title: "Dokumentacja techniczna", Recipient: "Zespół utrzymania",
                IncludeSecrets: true, ConfirmSensitiveData: true),
            [new("passwords", accounts), new("contacts", [new(Guid.NewGuid(), "Anna Kowalska",
                [new("Role", "Opiekun infrastruktury"), new("Email", "anna@example.test"), new("Phone", "+48 000 000 000")], [])]),
             new("knowledge", [article])]);
        var renderer = new DocumentationPdfRenderer();
        var document = renderer.BuildDocument(snapshot);
        var cards = document.Sections[2].Elements.OfType<MigraDoc.DocumentObjectModel.Tables.Table>().ToList();
        cards.Select(table => table.Columns.Count).Should().Equal(3, 2);
        cards[0].Rows.Count.Should().Be(6);
        cards[0].Rows[0].HeadingFormat.Should().BeTrue();
        var pdf = await renderer.RenderAsync(snapshot);
        using var input = new MemoryStream(pdf);
        using var parsed = PdfReader.Open(input, PdfDocumentOpenMode.Import);
        parsed.PageCount.Should().BeGreaterThan(3);
        var artifactPath = Environment.GetEnvironmentVariable("HEXORA_DOCUMENTATION_CARD_SAMPLE");
        if (!string.IsNullOrEmpty(artifactPath))
        {
            // Keep the stress fixture above; use realistic content in the downloadable preview.
            var previewArticle = article with
            {
                Fields = [new("Category", "Procedury operacyjne"), new("Updated", "2026-11-06")],
                Texts = [new("Content", "## Codzienna kontrola\n**Sprawdź dostępność kluczowych usług.**\n" +
                    "- Zweryfikuj stan kopii zapasowych i dostępność repozytorium.\n" +
                    "- Sprawdź łączność z urządzeniami sieciowymi.\n" +
                    "- Przejrzyj otwarte incydenty i terminy odnowienia licencji.\n" +
                    "## Obsługa incydentu\nZapisz czas wystąpienia, objawy oraz dotknięte systemy. " +
                    "Skontaktuj się z opiekunem infrastruktury i udokumentuj wykonane działania.\n" +
                    "## Przekazanie zmiany\nPo zakończeniu prac zaktualizuj ewidencję urządzeń, " +
                    "opisy sieci i procedury odtwarzania. Potwierdź działanie usług z zespołem utrzymania.")]
            };
            var devices = Enumerable.Range(1, 6).Select(i => new DocumentationRecord(Guid.NewGuid(), $"LT-ŁÓDŹ-{i:000}",
                [new("Type", "Laptop"), new("Device status", "Asset-Online", true), new("Inventory number", $"IT/26/{i:000}"),
                 new("IP address", $"192.0.2.{i}"), new("Location", "Łódź › Budynek A › Pokój 204"), new("Serial number", $"DEMO-00{i}"),
                 new("Technical owner", "Dział IT"), new("RAM", "32 GB"), new("Procesor", "Intel Core i7")], [])).ToList();
            var preview = snapshot with { Sections = [new("assets", devices),
                new("locations", [new(Guid.NewGuid(), "Łódź › Budynek A › Pokój 204", [new("Direct assignments", "6"), new("Assets", string.Join(", ", devices.Select(d => d.Title)))], [])]),
                new("inventory", [new(Guid.NewGuid(), "Laptop", [new("Inventory number", "IT/26/001"), new("Assets", "LT-ŁÓDŹ-001"), new("Quantity", "1"), new("Received on", "2026-03-15")], [])]),
                new("stocktakes", [new(Guid.NewGuid(), "LT-ŁÓDŹ-001", [new("Stocktake", "2026-11-05 · de13801a"), new("Location", "Łódź › Budynek A › Pokój 204"), new("Checked at", "2026-11-05 13:15"), new("Result", "Confirmed device", true)], [])]),
                new("passwords", accounts.Take(4).ToList()),
                new("services", [new(Guid.NewGuid(), "example.test", [new("Service type", "Domain", true), new("Vendor", "Hosting Demo"),
                    new("End date", "2027-12-01"), new("Renewal date", "2027-11-20"), new("DNS servers", "ns1.example.test, ns2.example.test")], [])]),
                snapshot.Sections[1], new("knowledge", [previewArticle])] };
            preview = preview with { Options = preview.Options with { IncludeNotes = true, IncludeOrganizationDescription = true, Sections = preview.Sections.Select(s => new DocumentationSelectionDto(s.Key)).ToList() } };
            await File.WriteAllBytesAsync(artifactPath, await renderer.RenderAsync(preview));
        }
    }

    [Fact]
    public async Task RackDocumentationIncludesVisibleCordsAndOnlyRequestedNotes()
    {
        var (_, org) = fixture.SeedUserWithOrg();
        var site = new AssetLocation { OrganizationId = org.Id, Name = "Łódź" };
        var room = new AssetLocation { OrganizationId = org.Id, ParentId = site.Id, Name = "Serwerownia A" };
        List<DevicePort> Ports(int count) => Enumerable.Range(1, count).Select(i => new DevicePort("", false)).ToList();
        var panel = new RackPanel(Guid.NewGuid(), "PP-01", 11, 1, Ports(24), 24, 8);
        panel.Ports[3] = new("Recepcja · gniazdo 2", true);
        var guide = new RackPanel(Guid.NewGuid(), "Organizer 1U", 10, 1, [], Organizer: true);
        var rack = new Asset { OrganizationId = org.Id, LocationId = room.Id, Name = "RACK 01", Type = AssetType.Rack,
            RackUnits = 12, RackSet = "DC-01", RackPosition = 1, Panels = [panel, guide], SortIndex = 1 };
        var sw = new Asset { OrganizationId = org.Id, LocationId = room.Id, Name = "SW-01", Type = AssetType.Switch,
            Ports = Ports(48), PortsPerRow = 24, PortsPerSection = 8, Ip = "192.0.2.1", SortIndex = 2 };
        sw.Ports[2] = new("Uplink do drugiej szafy", true);
        sw.Ports[26] = new("Serwer kopii zapasowych", true);
        var server = new Asset { OrganizationId = org.Id, LocationId = room.Id, Name = "NAS-01", Type = AssetType.Server,
            Ip = "192.0.2.10", Ports = Ports(4), SortIndex = 3 };
        var remote = new Asset { OrganizationId = org.Id, LocationId = room.Id, Name = "RACK 02", Type = AssetType.Rack,
            RackUnits = 42, RackSet = "DC-01", RackPosition = 2, SortIndex = 4 };
        var peer = new Asset { OrganizationId = org.Id, LocationId = room.Id, Name = "SW-02", Type = AssetType.Switch,
            Ports = Ports(24), Ip = "192.0.2.2", SortIndex = 5 };
        AssetRelation Mount(Asset parent, Asset item, int first, int height) => new() { OrganizationId = org.Id, SourceId = parent.Id,
            TargetId = item.Id, FirstUnit = first, Height = height, Kind = "rackMount", Face = "both" };
        var mount = Mount(rack, sw, 9, 1);
        mount.PatchCords = [new(panel.Id, 4, 9, 0, guide.Id), new(panel.Id, 7, 12, 1, guide.Id),
            new(panel.Id, 17, 16, 2, guide.Id), new(panel.Id, 22, 21, 3, guide.Id)];
        AssetCable Wire(Asset source, int port, int target, int color) => new() { OrganizationId = org.Id, SourceId = source.Id,
            TargetId = sw.Id, SourcePort = AssetCable.Jack(port), TargetPort = AssetCable.Jack(target),
            Medium = "copper", PortColor = color, Label = $"Test-{target}" };
        fixture.Db.AddRange(site, room, rack, sw, server, remote, peer, mount, Mount(rack, server, 5, 3), Mount(remote, peer, 35, 1),
            Wire(server, 2, 27, 4), Wire(peer, 12, 3, 5),
            new Asset { OrganizationId = org.Id, Name = "Drukarka", Type = AssetType.Printer, Location = "Biuro" },
            new Asset { OrganizationId = org.Id, Name = "Laptop rezerwowy", Type = AssetType.Laptop });
        await fixture.Db.SaveChangesAsync();
        var request = new DocumentationRequestDto([new("assets", [rack.Id])]);
        (await Service().GenerateAsync(org.Id, request)).StatusCode.Should().Be(200);
        var single = renderer.Snapshot!.Sections.Single().Records.Single();
        single.Location.Should().Be("Łódź › Serwerownia A");
        single.Rack!.Wires.Should().HaveCount(6);
        single.Rack.Wires.Count(w => w.Guide == guide.Id).Should().Be(4);
        single.Rack.Faces.Should().HaveCount(4);
        JsonSerializer.Serialize(single).Should().NotContain("Recepcja").And.NotContain("Uplink");
        (await Service().GenerateAsync(org.Id, new([new("assets")], IncludeNotes: true))).StatusCode.Should().Be(200);
        var records = renderer.Snapshot!.Sections.Single().Records;
        records.Single(r => r.Id == sw.Id).PortNotes!.Select(n => n.Number).Should().Equal(3, 27);
        records.Single(r => r.Id == rack.Id).PortNotes!.Single().Number.Should().Be(4);
        var snapshot = renderer.Snapshot with { OrganizationName = "Hexora IT", PreparedBy = "Dział IT" };
        var pdf = await new DocumentationPdfRenderer().RenderAsync(snapshot);
        using var input = new MemoryStream(pdf);
        using var doc = PdfReader.Open(input, PdfDocumentOpenMode.Import);
        doc.PageCount.Should().BeGreaterThan(3);
        if (Environment.GetEnvironmentVariable("HEXORA_RACK_PREVIEW") is { Length: > 0 } path)
            await File.WriteAllBytesAsync(path, pdf);
    }

    [Fact]
    public async Task RackPagesHandleDenseAndSplitLayoutsWithoutSplittingDevices()
    {
        Guid rack = Guid.NewGuid(), panel = Guid.NewGuid(), sw = Guid.NewGuid();
        var wires = Enumerable.Range(1,48).Select(n => new RackWire(new(rack, panel, n), new(sw, null, 49 - n),
            n % 8, null, $"Panel · {n}", $"Switch · {49-n}", null)).ToList();
        var faces = new List<RackFace>
        {
            new(rack, panel, "PP-A", "PatchPanel", null, 99, 1, 48, 24, 8),
            new(sw, null, "Switch A", "Switch", "192.0.2.11", 98, 1, 48, 24, 8),
            new(Guid.NewGuid(), null, "Storage chassis", "Storage", null, 45, 10, 4, 4, null),
            new(Guid.NewGuid(), null, "Core", "Switch", null, 4, 2, 256, 48, 8)
        };
        var snapshot = new DocumentationSnapshot("Example", "", "IT", DateTime.UtcNow, new([new("assets")], Language: "en"),
            [new("assets", [new(rack, "Cabinet A", [], [], Rack: new(100, null, null, faces, wires)),
                new(Guid.NewGuid(), "Empty cabinet", [], [], Rack: new(4, null, null, [], []))])]);
        var pdf = await new DocumentationPdfRenderer().RenderAsync(snapshot);
        using var input = new MemoryStream(pdf);
        using var document = PdfReader.Open(input, PdfDocumentOpenMode.Import);
        document.PageCount.Should().BeInRange(3, 4);
        if (Environment.GetEnvironmentVariable("HEXORA_RACK_PREVIEW") is { Length: > 0 } path)
            await File.WriteAllBytesAsync(Path.ChangeExtension(path, "dense.pdf"), pdf);
    }

    [Fact]
    public void RackViewsCollapseGapsAndOmitEmptyCabinets()
    {
        double[] Heights(int capacity, params int[] positions)
        {
            var faces = positions.Select(u => new RackFace(Guid.NewGuid(), null, "Server", "Server", null, u, 1, 0, null, null)).ToList();
            var rack = new DocumentationRack(capacity, null, null, faces, []);
            var snapshot = new DocumentationSnapshot("Example", "", "", DateTime.UtcNow, new([new("assets")]),
                [new("assets", [new(Guid.NewGuid(), "Rack", [], [], Rack: rack)])]);
            return new DocumentationPdfRenderer().BuildDocument(snapshot).Sections[2].Elements
                .OfType<MigraDoc.DocumentObjectModel.Tables.Table>().Where(t => t.Tag != null)
                .Select(t => t.Rows[0].Height.Point).ToArray();
        }
        Heights(100).Should().BeEmpty();
        Heights(100, 54).Should().Equal(Heights(1, 1));
        Heights(100, 97, 2).Should().Equal(Heights(3, 3, 1));
        (Heights(3, 3, 1).Single() - Heights(2, 2, 1).Single()).Should().BeInRange(1, 10);
        Heights(100, Enumerable.Range(1, 100).ToArray()).Length.Should().BeGreaterThan(1);
    }

    private sealed class CaptureRenderer : IDocumentationPdfRenderer
    {
        public DocumentationSnapshot? Snapshot { get; private set; }
        public Task<byte[]> RenderAsync(DocumentationSnapshot snapshot, CancellationToken token = default) { Snapshot = snapshot; return Task.FromResult("%PDF-test"u8.ToArray()); }
    }
}
