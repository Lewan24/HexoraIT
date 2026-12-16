using System.Globalization;
using System.Linq.Expressions;
using System.Net;
using HexoraITApi.Api.Interfaces;
using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Application.Documentation;

public sealed partial class DocumentationService(AppDbContext db, ICurrentUserContext user, IPasswordCipher cipher, IDocumentationPdfRenderer renderer)
{
    public async Task<ApiOperationResult> GetOptionsAsync(Guid organizationId, CancellationToken token = default)
    {
        if (!await CanExportAsync(organizationId)) return Forbidden();
        var hidden = await db.Organizations.Where(o => o.Id == organizationId).Select(o => o.HiddenModules).SingleAsync(token);
        var sections = new List<DocumentationSectionOptionDto>();
        foreach (var key in DocumentationCatalog.Sections)
        {
            if (key == "operations" && !await user.HasPermissionAsync(organizationId, "operations")) continue;
            var count = await ItemQuery(organizationId, key).CountAsync(token);
            sections.Add(new(key, count, count > 0 && DocumentationCatalog.Defaults.Contains(key) && !hidden.Contains(key switch { "locations" => "assets", "services" => "contracts", _ => key })));
        }
        return new(200, new DocumentationOptionsDto(sections));
    }

    public async Task<ApiOperationResult> GetItemsAsync(Guid organizationId, string key, PaginationParameters pagination, CancellationToken token = default, string? search = null)
    {
        if (!await CanExportAsync(organizationId)) return Forbidden();
        if (!DocumentationCatalog.Sections.Contains(key) || !Pagination.TryResolve(pagination, out var window)) return new(400);
        if (key == "operations" && !await user.HasPermissionAsync(organizationId, "operations")) return Forbidden();
        if (search?.Length > 200) return new(400);
        var query = ItemQuery(organizationId, key);
        if (!string.IsNullOrWhiteSpace(search)) { var term = search.Trim().ToLowerInvariant(); query = query.Where(item => item.Name.ToLower().Contains(term)); }
        var count = await query.CountAsync(token);
        var items = await query.OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(item => item.Id).Skip(window.Offset).Take(window.PageSize).ToListAsync(token);
        return new(200, items.Select(item => new ResourceOptionDto(item.Id, item.Name)).ToList(), Pagination: new PaginationMetadata(count, window));
    }

    public async Task<ApiOperationResult> GenerateAsync(Guid organizationId, DocumentationRequestDto options, CancellationToken token = default)
    {
        if (!await CanExportAsync(organizationId)) return Forbidden();
        var error = Validate(options);
        if (error is not null) return new(400, error);
        if (options.Sections.Any(s => s.Key == "operations") && !await user.HasPermissionAsync(organizationId, "operations")) return Forbidden();
        var org = await db.Organizations.AsNoTracking().SingleAsync(o => o.Id == organizationId, token);
        var sections = new List<DocumentationSection>();
        var count = 0;
        long characters = 0;
        foreach (var selection in options.Sections)
        {
            token.ThrowIfCancellationRequested();
            List<DocumentationRecord> records;
            try { records = await ReadSectionAsync(organizationId, selection, options, token); }
            catch (DocumentationTooLargeException) { return new(413, "The selected documentation is too large for one PDF. Select fewer records or sections."); }
            // Reject stale/foreign selections instead of silently exporting a different scope.
            if (selection.ItemIds is not null && records.Select(item => item.Id).Distinct().Count() != selection.ItemIds.Distinct().Count())
                return new(400, "Some selected records are unavailable in this organization. Refresh the selection.");
            count += records.Count;
            characters += records.Sum(record => (long)record.Title.Length + record.Fields.Sum(field => (long)field.Value.Length) + record.Texts.Sum(text => (long)text.Content.Length) +
                (record.Addresses?.Sum(ip => (long)ip.Ip.Length + ip.Label.Length + ip.Status.Length + ip.Notes.Length + ip.Details.Length) ?? 0));
            if (count > DocumentationCatalog.MaxRecords || characters > DocumentationCatalog.MaxCharacters)
                return new(413, "The selected documentation is too large for one PDF. Select fewer records or sections.");
            if (selection.Key != "operations")
                records = records.OrderBy(record => record.SortIndex ?? int.MaxValue)
                    .ThenBy(record => record.Title, StringComparer.Create(CultureInfo.GetCultureInfo(options.Language), true))
                    .ThenBy(record => record.Id).ToList();
            sections.Add(new(selection.Key, records));
        }
        var preparedBy = await db.Users.Where(u => u.Id == user.UserId).Select(u => u.DisplayName).SingleAsync(token);
        var snapshot = new DocumentationSnapshot(org.Name, options.IncludeOrganizationDescription ? org.Description : "", preparedBy, DateTime.UtcNow, options, sections);
        var pdf = await renderer.RenderAsync(snapshot, token);
        if (!await CanExportAsync(organizationId)) return Forbidden();
        if (options.Sections.Any(s => s.Key == "operations") && !await user.HasPermissionAsync(organizationId, "operations")) return Forbidden();
        return new(200, new DocumentationPdf(pdf, $"documentation-{organizationId:N}-{snapshot.GeneratedAt:yyyyMMdd}.pdf"));
    }

    private async Task<bool> CanExportAsync(Guid id) => await user.HasAccessAsync(id) && await user.GetRoleAsync(id) is OrgRole.Owner or OrgRole.Admin;
    private static ApiOperationResult Forbidden() => new(403);
    private static string? Validate(DocumentationRequestDto options)
    {
        if (options.Sections is null || options.Sections.Count < 1 || options.Sections.Count > DocumentationCatalog.Sections.Length || options.Language is not ("pl" or "en") ||
            options.Title is null || options.Title.Length > 200 || options.Recipient is null || options.Recipient.Length > 200)
            return "Invalid report options.";
        if (options.IncludeSecrets && !options.ConfirmSensitiveData) return "Explicit confirmation is required to export passwords or license keys.";
        if (options.Sections.Any(section => section is null || !DocumentationCatalog.Sections.Contains(section.Key) || section.ItemIds?.Count > DocumentationCatalog.MaxRecords || section.ItemIds?.Contains(Guid.Empty) == true) ||
            options.Sections.Select(section => section.Key).Distinct().Count() != options.Sections.Count)
            return "Invalid report sections or record selection.";
        return null;
    }

    private sealed class DocumentationItemRow { public Guid Id { get; set; } public string Name { get; set; } = ""; public int? SortIndex { get; set; } }

    private IQueryable<DocumentationItemRow> ItemQuery(Guid org, string key) => key switch
    {
        "operations" => db.OperationRecords.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Number + " — " + x.Title, SortIndex = x.SortIndex }),
        "assets" => db.Assets.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "networks" => db.Subnets.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "passwords" => db.Passwords.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "licenses" => db.Licenses.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "contacts" => db.Contacts.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "locations" => db.AssetLocations.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = null }),
        "inventory" => db.InventoryEntries.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Number + " — " + x.Name, SortIndex = x.SortIndex }),
        "stocktakes" => db.Stocktakes.Where(x => x.OrganizationId == org && x.UserId == user.UserId && x.ClosedAt != null)
            .Select(x => new DocumentationItemRow { Id = x.Id, Name = x.StartedAt.Date.ToString() + " · " + x.Id.ToString().Substring(0, 8), SortIndex = null }),
        "services" => db.Contracts.Where(x => x.OrganizationId == org && x.Service != null).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "contracts" => db.Contracts.Where(x => x.OrganizationId == org && x.Service == null).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "knowledge" => db.KnowledgeArticles.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Title, SortIndex = x.SortIndex }),
        "warranty" => db.WarrantyItems.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "files" => db.StoredFiles.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "groups" => db.Groups.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "projects" => db.Projects.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Name, SortIndex = x.SortIndex }),
        "plans" => db.Plans.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Title, SortIndex = x.SortIndex }),
        "incidents" => db.Incidents.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Title, SortIndex = x.SortIndex }),
        "tasks" => db.Tasks.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Title, SortIndex = x.SortIndex }),
        "diagram" => db.DiagramNodes.Where(x => x.OrganizationId == org).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Label, SortIndex = x.SortIndex }),
        "private-notes" => db.PrivateNotes.Where(x => x.OrganizationId == org && x.UserId == user.UserId).Select(x => new DocumentationItemRow { Id = x.Id, Name = x.Title, SortIndex = x.SortIndex }),
        _ => throw new ArgumentOutOfRangeException(nameof(key))
    };

    private async Task<Dictionary<Guid, string>> AssetNamesAsync(Guid org, IEnumerable<IAssetLinks> records, CancellationToken token)
    {
        var ids = records.SelectMany(record => record.AssetIds).Distinct().ToArray();
        if (ids.Length == 0) return [];
        return await db.Assets.Where(a => a.OrganizationId == org && ids.Contains(a.Id))
            .ToDictionaryAsync(a => a.Id, a => a.Name, token);
    }

    private async Task<List<T>> ReadAsync<T>(IQueryable<T> query, DocumentationSelectionDto selection, Expression<Func<T, Guid>> id, CancellationToken token) where T : class, IOrderedRecord
    {
        if (selection.ItemIds is not null)
        {
            var contains = Expression.Call(Expression.Constant(selection.ItemIds), typeof(List<Guid>).GetMethod(nameof(List<Guid>.Contains))!, id.Body);
            query = query.Where(Expression.Lambda<Func<T, bool>>(contains, id.Parameters));
        }
        return await query.AsNoTracking().OrderBy(item => item.SortIndex ?? int.MaxValue).ThenBy(id).Take(DocumentationCatalog.MaxRecords + 1).ToListAsync(token);
    }

    private static DocumentationField F(string label, object? value) => new(label, value switch
    {
        null => "", DateOnly date => date == DateOnly.MinValue ? "" : date.ToString("yyyy-MM-dd"),
        DateTime date => date == DateTime.MinValue ? "" : date.ToUniversalTime().ToString("yyyy-MM-dd HH:mm 'UTC'"),
        bool flag => flag ? "Yes" : "No", IFormattable number => number.ToString(null, CultureInfo.InvariantCulture), _ => value.ToString() ?? ""
    }, value is bool or Enum);
    private static DocumentationRecord R(IOrderedRecord source, Guid id, string title, params DocumentationField[] fields) => new(id, title, fields.Where(field => !string.IsNullOrWhiteSpace(field.Value)).ToList(), [], source.SortIndex);
    private static DocumentationRecord Text(DocumentationRecord record, string label, string? value, bool include = true)
    {
        if (include && !string.IsNullOrWhiteSpace(value)) record.Texts.Add(new(label, value));
        return record;
    }
    private async Task<List<DocumentationRecord>> ReadSectionAsync(Guid org, DocumentationSelectionDto selection, DocumentationRequestDto options, CancellationToken token)
    {
        var records = new List<DocumentationRecord>();
        switch (selection.Key)
        {
            case "operations":
                return await ReadOperationsAsync(org, selection, options, token);
            case "inventory":
                var entries = await ReadAsync(db.InventoryEntries.Where(e => e.OrganizationId == org), selection, e => e.Id, token);
                var linkedIds = entries.SelectMany(e => e.AssetIds).Distinct().ToArray();
                var linked = await db.Assets.Where(a => a.OrganizationId == org && linkedIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, token);
                foreach (var e in entries)
                {
                    var record = R(e, e.Id, e.Name, F("Inventory number", e.Number), F("Received on", e.ReceivedOn),
                        F("Quantity", e.Quantity), F("Assets", string.Join(", ", e.AssetIds.Where(linked.ContainsKey).Select(id => linked[id]))));
                    if (options.IncludeFinancials && e.UnitValue.HasValue)
                    {
                        record.Fields.Add(F("Unit value", e.UnitValue));
                        record.Fields.Add(F("Total value", e.UnitValue * e.Quantity));
                    }
                    if (options.IncludeNotes) foreach (var extra in e.Fields) record.Fields.Add(F(extra.Label, extra.Value));
                    records.Add(record);
                }
                break;
            case "locations":
                var places = await db.AssetLocations.AsNoTracking().Where(p => p.OrganizationId == org).ToDictionaryAsync(p => p.Id, token);
                var byPlace = (await db.Assets.Where(a => a.OrganizationId == org && a.LocationId != null)
                    .OrderBy(a => a.Name).Select(a => new { a.LocationId, a.Name }).ToListAsync(token)).ToLookup(a => a.LocationId!.Value);
                var selectedPlaces = selection.ItemIds?.ToHashSet();
                foreach (var p in places.Values.Where(p => selectedPlaces == null || selectedPlaces.Contains(p.Id))
                    .OrderBy(p => AssetLocation.Path(p.Id, places)).Take(DocumentationCatalog.MaxRecords + 1))
                    records.Add(R(p, p.Id, AssetLocation.Path(p.Id, places) ?? p.Name, F("Direct assignments", byPlace[p.Id].Count()),
                        F("Assets", string.Join(", ", byPlace[p.Id].Select(a => a.Name)))));
                break;
            case "stocktakes":
                var counts = db.Stocktakes.AsNoTracking().Where(s => s.OrganizationId == org && s.UserId == user.UserId && s.ClosedAt != null);
                if (selection.ItemIds != null) counts = counts.Where(s => selection.ItemIds.Contains(s.Id));
                var visibleAssets = (await db.Assets.Where(a => a.OrganizationId == org).Select(a => a.Id).ToListAsync(token)).ToHashSet();
                await foreach (var sheet in counts.OrderByDescending(s => s.StartedAt).AsAsyncEnumerable().WithCancellation(token))
                {
                    var rows = sheet.Rows.Where(r => visibleAssets.Contains(r.AssetId)).ToList();
                    if (rows.Count == 0) continue;
                    foreach (var row in rows)
                    {
                        var status = !row.Expected ? "Additional device" : row.SeenAt == null ? "Missing device" :
                            row.FoundId.HasValue && row.FoundId != row.LocationId ? "Different location" : "Confirmed device";
                        var fields = new[] { F("Stocktake", $"{sheet.StartedAt:yyyy-MM-dd} · {sheet.Id.ToString()[..8]}"),
                            F("Device ID", row.AssetId.ToString()[..8]), F("Location", row.Location), F("Found at", row.Found),
                            F("Checked at", row.SeenAt), new DocumentationField("Result", status, true) };
                        records.Add(new(sheet.Id, row.Name, fields.Where(v => v.Value != "").ToList(), []));
                        if (records.Count > DocumentationCatalog.MaxRecords) throw new DocumentationTooLargeException();
                    }
                }
                break;
            case "assets":
                var devices = await ReadAsync(db.Assets.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var deviceIds = devices.Select(a => a.Id).ToArray();
                var relations = await db.AssetRelations.AsNoTracking().Where(r => r.OrganizationId == org &&
                    (deviceIds.Contains(r.SourceId) || deviceIds.Contains(r.TargetId))).ToListAsync(token);
                var endpoints = relations.SelectMany(r => new[] { r.SourceId, r.TargetId }).Distinct().ToArray();
                var names = await db.Assets.Where(a => a.OrganizationId == org && endpoints.Contains(a.Id))
                    .ToDictionaryAsync(a => a.Id, a => a.Name, token);
                var ledger = (await db.InventoryEntries.Where(e => e.OrganizationId == org)
                    .Select(e => new { e.Number, e.AssetIds, e.UnitValue }).ToListAsync(token))
                    .SelectMany(e => e.AssetIds.Select(id => (id, e))).ToLookup(pair => pair.id, pair => pair.e);
                var outgoing = relations.ToLookup(r => r.SourceId);
                var incoming = relations.ToLookup(r => r.TargetId);
                foreach (var x in devices)
                {
                    var record = R(x, x.Id, x.Name, F("Type", x.Type), F("IP address", x.Ip), F("Location", x.Location), F("Owner", x.Owner),
                        F("Technical owner", x.TechnicalOwner), F("Criticality", x.Criticality == AssetCriticality.Unspecified ? null : x.Criticality), F("Serial number", x.Serial));
                    record.Fields.Add(new("Device status", "Asset-" + x.Status, true));
                    if (ledger[x.Id].FirstOrDefault() is { } entry)
                    {
                        record.Fields.Add(F("Inventory number", entry.Number));
                        if (options.IncludeFinancials && entry.UnitValue != null) record.Fields.Add(F("Unit value", entry.UnitValue));
                    }
                    if (x.Type == AssetType.Rack) record.Fields.Add(F("Capacity (U)", x.RackUnits));
                    foreach (var spec in x.Specifications) record.Fields.Add(F(spec.Label, spec.Value));
                    foreach (var link in outgoing[x.Id].Concat(incoming[x.Id]))
                    {
                        var forward = link.SourceId == x.Id;
                        if (!names.TryGetValue(forward ? link.TargetId : link.SourceId, out var name)) continue;
                        var label = link.Kind switch
                        {
                            "rackMount" => forward ? "Mounted device" : "Mounted in",
                            "runsOn" => forward ? "Runs on" : "Hosts",
                            "connectsThrough" => forward ? "Connects through" : "Provides connectivity for",
                            _ => forward ? "Depends on" : "Required by"
                        };
                        record.Fields.Add(F(label, link.Kind == "rackMount" ? $"{name} · U{link.FirstUnit}–U{link.FirstUnit + link.Height - 1}" : name));
                    }
                    records.Add(Text(record, "Notes", x.Notes, options.IncludeNotes));
                }
                break;
            case "passwords":
                var vault = await db.PasswordFolders.Where(p => p.OrganizationId == org).AsNoTracking().ToDictionaryAsync(p => p.Id, token);
                foreach (var x in await ReadAsync(db.Passwords.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                {
                    var record = Text(R(x, x.Id, x.Name, F("Username", x.Username), F("Category", x.Category)), "Notes", x.Notes, options.IncludeNotes);
                    var path = new Stack<string>();
                    var visited = new HashSet<Guid>();
                    var parent = x.FolderId;
                    while (parent is Guid key && visited.Add(key) && vault.TryGetValue(key, out var folder))
                    {
                        path.Push(folder.Name);
                        parent = folder.ParentId;
                    }
                    if (path.Count != 0) record.Fields.Add(F("Folder", string.Join(" / ", path)));
                    if (x.UpdatedAt != default) record.Fields.Add(F("Updated", x.UpdatedAt));
                    if (options.IncludeSecrets) record.Fields.Add(F("Password", cipher.Decrypt(x.EncryptedPassword)));
                    records.Add(record);
                }
                break;
            case "licenses":
                foreach (var x in await ReadAsync(db.Licenses.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                {
                    var record = Text(R(x, x.Id, x.Name, F("Vendor", x.Vendor), F("License model", x.Type), F("Seats used / total", x.Seats > 0 || x.SeatsUsed > 0 ? $"{x.SeatsUsed} / {x.Seats}" : null), F("Expiry date", x.ExpiryDate),
                        F("Status", x.Status == LicenseStatus.Inactive ? x.Status : null)), "Notes", x.Notes, options.IncludeNotes);
                    if (options.IncludeSecrets && !string.IsNullOrWhiteSpace(x.LicenseKey)) record.Fields.Add(F("License key", x.LicenseKey));
                    if (options.IncludeFinancials) record.Fields.Add(F("Cost", $"{x.Cost} {x.Currency}"));
                    records.Add(record);
                }
                break;
            case "contacts":
                foreach (var x in await ReadAsync(db.Contacts.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                    records.Add(Text(R(x, x.Id, x.Name, F("Company", x.Company), F("Role", x.Role), F("Phone", x.Phone), F("Email", x.Email)), "Description", x.Description, options.IncludeNotes));
                break;
            case "services":
            case "contracts":
                var contracts = await ReadAsync(db.Contracts.Where(x => x.OrganizationId == org &&
                    (selection.Key == "services" ? x.Service != null : x.Service == null)), selection, x => x.Id, token);
                var services = contracts.Select(c => c.Service).OfType<ExternalService>().ToList();
                var serviceAssetIds = services.Select(s => s.AssetId).OfType<Guid>().ToArray();
                var articleIds = services.Select(s => s.ArticleId).OfType<Guid>().ToArray();
                var licenseIds = services.Select(s => s.LicenseId).OfType<Guid>().ToArray();
                var serviceAssets = await db.Assets.Where(a => a.OrganizationId == org && serviceAssetIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, token);
                var instructions = await db.KnowledgeArticles.Where(a => a.OrganizationId == org && articleIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Title, token);
                var licenses = await db.Licenses.Where(a => a.OrganizationId == org && licenseIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, token);
                foreach (var x in contracts)
                {
                    var record = Text(R(x, x.Id, x.Name, F("Vendor", x.Vendor), F("Category", x.Category), F("Status", x.Status == ContractStatus.Draft ? x.Status : null), F("Start date", x.StartDate), F("End date", x.EndDate), F("Auto-renewal", x.AutoRenew), F("Attachment", x.DocumentName)), "Notes", x.Notes, options.IncludeNotes);
                    if (x.Service is { } s)
                    {
                        record.Fields.RemoveAll(v => v.Label == "Category");
                        record.Fields.AddRange(new[] { new DocumentationField("Service type", s.Kind, true), new("Billing period", s.Billing, true),
                            F("Cancellation deadline", s.NoticeDate), F("Renewal date", s.RenewalDate), F("Registrar", s.Registrar),
                            F("DNS servers", s.Dns), F("Issuer", s.Issuer), F("Covered domains", s.Domains), F("Installation points", s.Installations),
                            F("Related asset", serviceAssets.GetValueOrDefault(s.AssetId ?? Guid.Empty)),
                            F("Instruction", instructions.GetValueOrDefault(s.ArticleId ?? Guid.Empty)),
                            F("License", licenses.GetValueOrDefault(s.LicenseId ?? Guid.Empty)) }.Where(v => v.Value.Length > 0));
                        foreach (var r in x.Renewals)
                            record.Fields.Add(F("Renewal", $"{r.OldEnd:yyyy-MM-dd} → {r.NewEnd:yyyy-MM-dd}" +
                                (options.IncludeFinancials ? $" · {r.OldCost} {r.OldCurrency} → {r.NewCost} {r.NewCurrency}" : "")));
                    }
                    if (options.IncludeFinancials) record.Fields.Add(F("Value", $"{x.Value} {x.Currency}"));
                    records.Add(record);
                }
                break;
            case "knowledge":
                var articles = await ReadAsync(db.KnowledgeArticles.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var articleAssets = await AssetNamesAsync(org, articles, token);
                foreach (var x in articles)
                    records.Add(Text(Text(R(x, x.Id, x.Title, F("Category", x.Category), F("Owner", x.Owner),
                        F("Revision", x.Version), new DocumentationField("Publication", x.State, true), F("Review required", x.RequiresReview), F("Next review", x.NextReview), F("Verified", x.VerifiedAt),
                        F("Assets", string.Join(", ", x.AssetIds.Where(articleAssets.ContainsKey).Select(id => articleAssets[id])))),
                        "Content", x.Content, options.IncludeKnowledgeContent), "Procedure steps",
                        string.Join("\n", x.Steps.Select((s, i) => $"{i + 1}. {s.Instruction} · {s.Responsible}")), options.IncludeKnowledgeContent));
                break;
            case "warranty":
                foreach (var x in await ReadAsync(db.WarrantyItems.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                    records.Add(Text(R(x, x.Id, x.Name, F("Vendor", x.Vendor), F("Serial number", x.SerialNumber), F("Type", x.WarrantyType), F("Warranty end", x.WarrantyEndDate), F("Contact", x.ContactName), F("Phone", x.ContactPhone), F("Email", x.ContactEmail), F("Attachment", x.DocumentName)), "Notes", x.Notes, options.IncludeNotes));
                break;
            case "tasks":
                var tasks = await ReadAsync(db.Tasks.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var taskAssets = await AssetNamesAsync(org, tasks, token);
                foreach (var x in tasks)
                    records.Add(Text(R(x, x.Id, x.Title, F("Status", x.Status), F("Priority", x.Priority), F("Assignee", x.Assignee), F("Due date", x.DueDate),
                        F("Assets", string.Join(", ", x.AssetIds.Where(taskAssets.ContainsKey).Select(id => taskAssets[id])))), "Description", x.Description));
                break;
            case "plans":
                var planNetworks = await user.HasPermissionAsync(org, "networks")
                    ? await db.Subnets.AsNoTracking().Where(network => network.OrganizationId == org).Select(network => new { network.Id, network.Name, network.Cidr }).ToDictionaryAsync(network => network.Id, token)
                    : null;
                foreach (var x in await ReadAsync(db.Plans.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                {
                    var record = Text(R(x, x.Id, x.Title, F("Status", x.Status), F("Priority", x.Priority), F("Target date", x.TargetDate)), "Description", x.Description);
                    if (planNetworks is not null)
                        foreach (var id in x.SubnetIds)
                            if (planNetworks.TryGetValue(id, out var network)) record.Fields.Add(F("Linked network", $"{network.Name} ({network.Cidr})"));
                    if (options.IncludeFinancials) record.Fields.Add(F("Estimated cost", x.EstimatedCost));
                    records.Add(record);
                }
                break;
            case "incidents":
                var incidents = await ReadAsync(db.Incidents.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var linkedNames = await AssetNamesAsync(org, incidents, token);
                foreach (var x in incidents)
                    records.Add(Text(Text(R(x, x.Id, x.Title, F("Status", x.Status), F("Severity", x.Severity), F("Occurred", x.OccurredAt), F("Resolved", x.ResolvedAt), F("Affected systems", string.Join(", ", x.AffectedSystems.Concat(x.AssetIds.Where(linkedNames.ContainsKey).Select(id => linkedNames[id])).Distinct()))), "Description", x.Description), "Resolution", x.Resolution));
                break;
            case "projects":
                foreach (var x in await ReadAsync(db.Projects.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                    records.Add(Text(R(x, x.Id, x.Name), "Description", x.Description));
                break;
            case "groups":
                foreach (var x in await ReadAsync(db.Groups.Where(x => x.OrganizationId == org), selection, x => x.Id, token))
                    records.Add(Text(Text(R(x, x.Id, x.Name, F("Type", x.Type), F("Members", string.Join(", ", x.Members))), "Description", x.Description), "Purpose", x.Purpose));
                break;
            case "private-notes":
                foreach (var x in await ReadAsync(db.PrivateNotes.Where(x => x.OrganizationId == org && x.UserId == user.UserId), selection, x => x.Id, token))
                    records.Add(Text(R(x, x.Id, x.Title), "Content", x.Content));
                break;
            case "files":
                var folders = await db.FileFolders.Where(x => x.OrganizationId == org).AsNoTracking().ToDictionaryAsync(x => x.Id, token);
                var files = await ReadAsync(db.StoredFiles.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var fileAssets = await AssetNamesAsync(org, files, token);
                foreach (var x in files)
                {
                    var path = new List<string>(); var visited = new HashSet<Guid>(); var parent = x.FolderId;
                    while (parent is { } folderId && folders.TryGetValue(folderId, out var folder) && visited.Add(folderId)) { path.Insert(0, folder.Name); parent = folder.ParentFolderId; }
                    records.Add(R(x, x.Id, x.Name, F("Folder", string.Join(" / ", path)),
                        F("Assets", string.Join(", ", x.AssetIds.Where(fileAssets.ContainsKey).Select(id => fileAssets[id])))));
                }
                break;
            case "networks":
                var networks = await ReadAsync(db.Subnets.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var networkIds = networks.Select(x => x.Id).ToList();
                var ips = await db.IPEntries.AsNoTracking().Where(ip => networkIds.Contains(ip.SubnetId) && ip.Subnet.OrganizationId == org &&
                    (ip.Status != IPEntryStatus.Free || ip.AssetId != null || ip.Label.Trim() != "" ||
                        (options.IncludeNotes && (ip.Notes.Trim() != "" || (ip.PlainText != null && ip.PlainText.Trim() != "")))))
                    .Take(DocumentationCatalog.MaxRecords + 1).ToListAsync(token);
                if (ips.Count > DocumentationCatalog.MaxRecords) throw new DocumentationTooLargeException();
                var ipsByNetwork = ips.ToLookup(ip => ip.SubnetId);
                var unlabeledAssetIds = ips.Where(ip => ip.AssetId.HasValue && string.IsNullOrWhiteSpace(ip.Label))
                    .Select(ip => ip.AssetId!.Value).Distinct().ToArray();
                var assetNames = await db.Assets.AsNoTracking().Where(asset => asset.OrganizationId == org && unlabeledAssetIds.Contains(asset.Id))
                    .ToDictionaryAsync(asset => asset.Id, asset => asset.Name, token);
                foreach (var x in networks)
                {
                    var record = Text(R(x, x.Id, x.Name, F("CIDR", x.Cidr), F("VLAN", x.Vlan), F("Type", x.Type), F("Gateway", x.Gateway), F("DNS", x.Dns),
                        F("DHCP range", x.DhcpStart is not null && x.DhcpEnd is not null ? $"{x.DhcpStart} – {x.DhcpEnd}" : null)), "Description", x.Description);
                    var addresses = ipsByNetwork[x.Id].OrderBy(ip => ip.SortIndex ?? int.MaxValue)
                        .ThenBy(ip => IpSubnetRange.TryAddress(ip.Ip, out var address) ? address : null, NetworkAddressComparer.Instance)
                        .ThenBy(ip => ip.Ip, StringComparer.Ordinal).ThenBy(ip => ip.Id)
                        .Select(ip => new DocumentationAddress(ip.Ip,
                            string.IsNullOrWhiteSpace(ip.Label) && ip.AssetId is { } assetId ? assetNames.GetValueOrDefault(assetId, "") : ip.Label,
                            ip.Status.ToString(),
                            options.IncludeNotes ? ip.Notes : "", options.IncludeNotes ? ip.PlainText ?? "" : "")).ToList();
                    records.Add(record with { Addresses = addresses });
                }
                break;
            case "diagram":
                var nodes = await ReadAsync(db.DiagramNodes.Where(x => x.OrganizationId == org), selection, x => x.Id, token);
                var nodeIds = nodes.Select(x => x.Id).ToList();
                var edges = await db.DiagramEdges.AsNoTracking().Where(x => x.OrganizationId == org && nodeIds.Contains(x.SourceNodeId) && nodeIds.Contains(x.TargetNodeId)).Take(DocumentationCatalog.MaxRecords + 1).ToListAsync(token);
                if (edges.Count > DocumentationCatalog.MaxRecords) throw new DocumentationTooLargeException();
                var nodesById = nodes.ToDictionary(node => node.Id);
                var edgesBySource = edges.ToLookup(edge => edge.SourceNodeId);
                foreach (var x in nodes)
                {
                    var record = R(x, x.Id, x.Label, F("Device type", x.DeviceType), F("IP address", x.Ip));
                    foreach (var edge in edgesBySource[x.Id].OrderBy(edge => nodesById[edge.TargetNodeId].Label, StringComparer.OrdinalIgnoreCase).ThenBy(edge => edge.Id))
                    {
                        var connectionType = DocumentationLabels.Get(edge.ConnectionType.ToString(), options.Language == "pl");
                        var connection = $"{nodesById[edge.TargetNodeId].Label} · {connectionType}";
                        if (!string.IsNullOrWhiteSpace(edge.Label)) connection += $" · {edge.Label}";
                        record.Fields.Add(F("Connection", connection));
                    }
                    records.Add(record);
                }
                break;
        }
        return records;
    }

    private sealed class NetworkAddressComparer : IComparer<IPAddress?>
    {
        public static readonly NetworkAddressComparer Instance = new();
        public int Compare(IPAddress? left, IPAddress? right)
        {
            if (left is null) return right is null ? 0 : 1;
            if (right is null) return -1;
            var first = left.GetAddressBytes();
            var second = right.GetAddressBytes();
            return first.Length != second.Length ? first.Length.CompareTo(second.Length) : first.AsSpan().SequenceCompareTo(second);
        }
    }
}
