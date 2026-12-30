using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;

namespace HexoraITApi.Application.DataTransfer;

public sealed record ImportedRecord(ArchiveEntity Schema, Guid OriginalId, object Entity);

// No ZIP paths are extracted. Temporary files always receive server-generated names.
public sealed class ArchivePackage : IAsyncDisposable
{
    public ArchiveManifest Manifest { get; private set; } = null!;
    public List<ImportedRecord> Records { get; } = [];
    public Dictionary<(string Kind, Guid Id), ImportedRecord> Index { get; } = [];
    public Dictionary<string, (string Path, ValidatedUpload Upload)> Files { get; } = [];
    private readonly List<string> temporaryPaths = [];

    public static async Task<ArchivePackage> ReadAsync(Stream input, AppDbContext db, CancellationToken token, string? archivePassword = null)
    {
        var package = new ArchivePackage();
        try
        {
            ArchiveZipGuard.Validate(input, token);
            using var zip = new ArchiveZipReader(input, archivePassword);
            if (zip.Entries.Count is < 1 or > ArchiveSchema.MaxFiles + 1) Invalid("Invalid archive entry count.");
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            long declaredBytes = 0;
            foreach (var entry in zip.Entries)
            {
                if (!names.Add(entry.FullName) || entry.FullName.Contains('\\') || entry.FullName.Contains("..") ||
                    entry.FullName.StartsWith('/') || entry.FullName.Contains(':') ||
                    ((entry.ExternalAttributes >> 16) & 0xF000) == 0xA000)
                    Invalid("Duplicate, unsafe or symbolic-link archive entry.");
                if (entry.Length < 0 || entry.Length > ArchiveSchema.MaxExpandedBytes - declaredBytes) Invalid("Archive expands beyond the size limit.", 413);
                declaredBytes += entry.Length;
            }
            var manifestEntry = zip.GetEntry("data.json") ?? throw new ArchiveValidationException("The archive has no data.json manifest.");
            await using (var data = manifestEntry.Open())
            {
                using var bytes = new MemoryStream();
                await CopyBoundedAsync(data, bytes, ArchiveSchema.MaxManifestBytes, token);
                using var json = JsonDocument.Parse(bytes.ToArray(), new JsonDocumentOptions { MaxDepth = 24 });
                RejectDuplicateProperties(json.RootElement);
                package.Manifest = json.RootElement.Deserialize<ArchiveManifest>(ArchiveSchema.Json)
                    ?? throw new ArchiveValidationException("Invalid archive manifest.");
            }
            package.ValidateRecords(db);
            var expected = new HashSet<string>(StringComparer.Ordinal) { "data.json" };
            long actualBytes = manifestEntry.Length;
            foreach (var file in package.Manifest.Files)
            {
                if (file is null) Invalid("Invalid file descriptor.");
                if (file.Size > ArchiveSchema.MaxFileBytes) Invalid("File exceeds the 8 GiB size limit.", 413);
                var entryName = ArchiveSchema.FileEntry(file.Kind, file.RecordId);
                if (file.Entry != entryName || !expected.Add(entryName) || file.Size is < 0 or > ArchiveSchema.MaxFileBytes ||
                    file.Sha256 is null || file.Sha256.Length != 64)
                    Invalid("Invalid or duplicate file descriptor.");
                var entry = zip.GetEntry(entryName) ?? throw new ArchiveValidationException("A file listed in the manifest is missing.");
                if (entry.Length != file.Size) Invalid("File size does not match the manifest.");
                var path = Path.GetTempFileName();
                package.temporaryPaths.Add(path);
                await using (var source = entry.Open())
                await using (var destination = File.Create(path))
                {
                    var copied = await CopyBoundedAsync(source, destination, Math.Min(ArchiveSchema.MaxFileBytes, ArchiveSchema.MaxExpandedBytes - actualBytes), token);
                    if (copied != file.Size) Invalid("File content size does not match the manifest.");
                    actualBytes += copied;
                }
                await using var staged = File.OpenRead(path);
                var hash = Convert.ToHexString(await SHA256.HashDataAsync(staged, token));
                if (!hash.Equals(file.Sha256, StringComparison.OrdinalIgnoreCase)) Invalid("File checksum mismatch.");
                if (!package.Index.TryGetValue((file.Kind, file.RecordId), out var owner))
                    Invalid("Attachment owner does not exist.");
                var name = owner.Entity switch
                {
                    StoredFile stored => stored.Name,
                    Contract contract => contract.DocumentName,
                    WarrantyItem warranty => warranty.DocumentName,
                    _ => throw new ArchiveValidationException("Unsupported attachment owner.")
                };
                if (string.IsNullOrEmpty(name)) Invalid("Missing attachment file name.");
                staged.Position = 0;
                var incoming = new FormFile(staged, 0, staged.Length, "file", name!);
                var upload = owner.Entity is StoredFile { MimeType: NetworkProjectFile.ContentType }
                    ? await NetworkProjectFile.ValidateAsync(incoming, token)
                    : await FileUploadSecurity.ValidateAsync(incoming, ArchiveSchema.MaxFileBytes, token);
                if (upload.FileName != name) Invalid("Unsafe attachment file name.");
                // Attachment types come from validation of the bytes. The project marker selects the JSON validator.
                switch (owner.Entity)
                {
                    case StoredFile stored:
                        if (upload.ContentType == NetworkProjectFile.ContentType && stored.FolderId is not null)
                            Invalid("Network projects cannot belong to a file folder.");
                        stored.MimeType = upload.ContentType;
                        break;
                    case Contract contract: contract.DocumentMimeType = upload.ContentType; break;
                    case WarrantyItem warranty: warranty.DocumentMimeType = upload.ContentType; break;
                }
                package.Files.Add(entryName, (path, upload));
            }
            if (zip.Entries.Any(entry => !expected.Contains(entry.FullName))) Invalid("The archive contains unexpected entries.");
            var attachments = package.Manifest.Files.ToDictionary(f => (f.Kind, f.RecordId));
            foreach (var record in package.Records)
            {
                var size = record.Entity switch
                {
                    StoredFile stored => stored.Size,
                    Contract contract => contract.DocumentSize,
                    WarrantyItem warranty => warranty.DocumentSize,
                    _ => null
                };
                var hasAttachment = record.Entity is StoredFile || record.Entity is Contract { DocumentName: not null } ||
                    record.Entity is WarrantyItem { DocumentName: not null };
                attachments.TryGetValue((record.Schema.Kind, record.OriginalId), out var file);
                if (hasAttachment != (file is not null) || (file is not null && size != file.Size)) Invalid("Attachment metadata is incomplete or inconsistent.");
            }
            return package;
        }
        catch
        {
            await package.DisposeAsync();
            throw;
        }
    }

    private void ValidateRecords(AppDbContext db)
    {
        var manifest = Manifest;
        if (manifest.Format != "hexorait-organization" || manifest.Version != 1 || manifest.Records is null || manifest.Files is null ||
            string.IsNullOrWhiteSpace(manifest.OrganizationName) || manifest.OrganizationName.Length > 200 ||
            manifest.Records.Keys.Except(ArchiveSchema.Entities.Select(schema => schema.Kind)).Any() ||
            manifest.Files.Count > ArchiveSchema.MaxFiles)
            Invalid("Unsupported or incomplete archive manifest.");
        var count = 0;
        foreach (var schema in ArchiveSchema.Entities)
        {
            if ((schema.Type == typeof(PasswordFolder) || schema.Type == typeof(AssetRelation) || schema.Type == typeof(AssetCable) || schema.Type == typeof(AssetLocation) || schema.Type == typeof(KnowledgeRecord) || schema.Type == typeof(InventoryEntry)) && !manifest.Records.ContainsKey(schema.Kind)) continue;
            if (!manifest.Records.TryGetValue(schema.Kind, out var items) || items is null) Invalid("Missing data section.");
            count += items!.Count;
            if (count > ArchiveSchema.MaxRecords) Invalid("Too many records in the archive.", 413);
            var seen = new HashSet<Guid>();
            foreach (var item in items)
            {
                if (item is null || item.Id == Guid.Empty || !seen.Add(item.Id) || item.Data is null) Invalid("Invalid or duplicate record identifier.");
                var fields = schema.Fields.Concat(schema.Type == typeof(PasswordEntry) ? ["Password"] : Array.Empty<string>()).ToHashSet(StringComparer.Ordinal);
                var keys = item!.Data.Keys.ToHashSet(StringComparer.Ordinal);
                if (schema.Type == typeof(KnowledgeArticle) && !keys.Contains(nameof(KnowledgeArticle.State)))
                    fields.ExceptWith("Owner State ReviewDays NextReview VerifiedAt RequiresReview Version Steps".Split(' '));
                if (schema.Type == typeof(Contract) && !keys.Contains(nameof(Contract.Service)))
                    fields.ExceptWith([nameof(Contract.Service), nameof(Contract.Renewals), nameof(Contract.ServiceVersion)]);
                if (schema.Type == typeof(AssetRelation) && !keys.Contains("PatchCords")) fields.Remove("PatchCords");
                if (schema.Type == typeof(AssetRelation) && !keys.Contains("FirstUnit")) fields.ExceptWith(["FirstUnit", "Height", "Face"]);
                if (schema.Type == typeof(AssetCable) && !keys.Contains("OrganizerId")) fields.Remove("OrganizerId");
                if (schema.Type == typeof(AssetCable) && !keys.Contains("PortColor")) fields.Remove("PortColor");
                if (schema.Type == typeof(Asset) && !keys.Contains("RackSet")) fields.ExceptWith(["RackSet", "RackPosition"]);
                if (schema.Type == typeof(Asset) && !keys.Contains("PortsPerSection")) fields.Remove("PortsPerSection");
                if (schema.Type == typeof(Asset) && !keys.Contains("PortsPerRow")) fields.Remove("PortsPerRow");
                if (schema.Type == typeof(Asset) && !keys.Contains("HardwareVersion"))
                    fields.ExceptWith(["ManagedSwitch", "HardwareVersion", "Ports", "Panels"]);
                if (schema.Type == typeof(Asset) && !keys.Contains("RackUnits")) fields.Remove("RackUnits");
                if (schema.Type == typeof(Asset) && !keys.Contains(nameof(Asset.Specifications)))
                    fields.Remove(nameof(Asset.Specifications));
                if (schema.Type == typeof(Asset) && !keys.Contains(nameof(Asset.LocationId)) && !keys.Contains(nameof(Asset.OriginalLocation)))
                    fields.ExceptWith([nameof(Asset.LocationId), nameof(Asset.OriginalLocation)]);
                if (schema.Type == typeof(Asset) && !keys.Contains(nameof(Asset.TechnicalOwner)) && !keys.Contains(nameof(Asset.Criticality)))
                    fields.ExceptWith([nameof(Asset.TechnicalOwner), nameof(Asset.Criticality)]);
                if (schema.Type == typeof(Subnet) && !keys.Contains(nameof(Subnet.DhcpStart)) && !keys.Contains(nameof(Subnet.DhcpEnd)))
                    fields.ExceptWith([nameof(Subnet.DhcpStart), nameof(Subnet.DhcpEnd)]);
                if (schema.Type == typeof(PasswordEntry) && !manifest.Records.ContainsKey("password-folders"))
                    fields.Remove(nameof(PasswordEntry.FolderId));
                if (schema.Type != typeof(Plan) && typeof(IAssetLinks).IsAssignableFrom(schema.Type) && !keys.Contains(nameof(IAssetLinks.AssetIds)))
                    fields.Remove(nameof(IAssetLinks.AssetIds));
                if (!fields.SetEquals(keys)) Invalid("Unexpected or missing record fields.");
                var entity = Activator.CreateInstance(schema.Type)!;
                schema.Property("Id").SetValue(entity, item.Id);
                foreach (var field in schema.Fields)
                {
                    if (!fields.Contains(field)) continue;
                    var property = schema.Property(field);
                    var value = item.Data[field].Deserialize(property.PropertyType, ArchiveSchema.Json);
                    var metadata = db.Model.FindEntityType(schema.Type)!.FindProperty(field)!;
                    if (value is null && !metadata.IsNullable) Invalid("A required field is null.");
                    if (value is string text && (text.Length > (metadata.GetMaxLength() ?? (schema.Type == typeof(KnowledgeRecord) ? 1500000 : 100_000)))) Invalid("A text field exceeds its size limit.");
                    var type = Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType;
                    if (value is not null && type.IsEnum && !Enum.IsDefined(type, value)) Invalid("Invalid enum value.");
                    if (value is double number && !double.IsFinite(number)) Invalid("Invalid numeric value.");
                    if (value is decimal money && (Math.Abs(money) >= 10_000_000_000_000_000m || decimal.Round(money, 2) != money)) Invalid("Invalid financial value.");
                    if (value is List<string> strings && (strings.Count > ArchiveSchema.MaxRecords || strings.Any(s => s is null || s.Length > 100_000))) Invalid("Invalid string collection.");
                    if (value is List<Guid> ids && (ids.Count > ArchiveSchema.MaxRecords || ids.Any(id => id == Guid.Empty))) Invalid("Invalid identifier collection.");
                    property.SetValue(entity, value);
                }
                if (schema.Type == typeof(PasswordEntry) && (item.Data["Password"].ValueKind != JsonValueKind.String || item.Data["Password"].GetString()!.Length > 100_000))
                    Invalid("Invalid credential value.");
                if (entity is KnowledgeArticle article && (article.State is not ("draft" or "pending" or "published" or "retired") ||
                    article.Owner.Length > 200 || article.Version is < 1 or > 1000000000 || article.ReviewDays is < 1 or > 3650 ||
                    !KnowledgeService.ValidSteps(article.Steps))) Invalid("Invalid article settings.");
                if (entity is Asset hardware && (!DevicePort.Valid(hardware.Ports) || !RackPanel.Valid(hardware.Panels, hardware.RackUnits) ||
                    hardware.RackSet?.Length > 80 || hardware.RackPosition is < 1 or > 999 || hardware.PortsPerSection is < 1 or > 256 || hardware.PortsPerRow is < 1 or > 256 || hardware.HardwareVersion < 0 || hardware.Panels.Count != 0 && hardware.Type != AssetType.Rack)) Invalid("Invalid device configuration.");
                if (entity is Asset { RackUnits: < 1 or > 100 }) Invalid("Invalid rack capacity.");
                if (entity is Subnet subnet)
                {
                    if (!IpSubnetRange.TryDhcpRange(subnet.Cidr, subnet.DhcpStart, subnet.DhcpEnd, out var first, out var last))
                        Invalid("Invalid DHCP range.");
                    subnet.DhcpStart = first;
                    subnet.DhcpEnd = last;
                }
                var record = new ImportedRecord(schema, item.Id, entity);
                Records.Add(record);
                Index.Add((schema.Kind, item.Id), record);
            }
        }
        if (count == 0) Invalid("The archive contains no documentation records.");
        ValidateRelations();
    }

    public void ValidateRelations()
    {
        var places = Records.Select(r => r.Entity).OfType<AssetLocation>().ToDictionary(p => p.Id);
        var paths = new Dictionary<Guid, string>();
        var uniquePaths = new HashSet<string>(StringComparer.Ordinal);
        foreach (var id in places.Keys)
        {
            var path = AssetLocation.Path(id, places);
            if (path is null || !uniquePaths.Add(path)) Invalid("Invalid or duplicate location.");
            paths.Add(id, path!);
        }
        var inventoryNumbers = new HashSet<string>();
        var assigned = new HashSet<Guid>();
        var assets = Records.Select(r => r.Entity).OfType<Asset>().ToDictionary(a => a.Id);
        var cableNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var ports = new HashSet<(Guid Asset, string Port)>();
        var panelPorts = new HashSet<(Guid Rack, Guid Panel, int Port)>();
        var mounted = new HashSet<Guid>();
        var units = new HashSet<(Guid Rack, string Face, int Unit)>();
        var relations = new HashSet<(Guid Source, Guid Target, string Kind)>();
        var ids = Records.GroupBy(r => r.Schema.Kind).ToDictionary(g => g.Key, g => g.Select(r => r.OriginalId).ToHashSet());
        void Reference(string kind, Guid? id)
        {
            if (id is { } value && (!ids.TryGetValue(kind, out var set) || !set.Contains(value))) Invalid("An archive relationship refers to a missing or foreign record.");
        }
        foreach (var record in Records)
        {
            switch (record.Entity)
            {
                case KnowledgeRecord entry:
                    Reference("knowledge", entry.ArticleId);
                    if (!KnowledgeService.ValidRecord(entry)) Invalid("Invalid article history.");
                    break;
                case Contract contract:
                    if (contract.Service is { } service)
                    {
                        if (!service.Valid(contract.EndDate) || contract.ServiceVersion < 0 || contract.Value < 0 ||
                            contract.StartDate > contract.EndDate) Invalid("Invalid service.");
                        Reference("assets", service.AssetId);
                        Reference("knowledge", service.ArticleId);
                        Reference("passwords", service.PasswordId);
                        Reference("licenses", service.LicenseId);
                    }
                    if (contract.Renewals.Any(r => r == null || r.NewEnd <= r.OldEnd || r.OldCurrency is not { Length: <= 10 }
                        || r.NewCurrency is not { Length: <= 10 })) Invalid("Invalid renewal.");
                    break;
                case Asset device when !InventoryService.ValidFields(device.Specifications):
                    Invalid("Invalid asset specifications.");
                    break;
                case Asset { LocationId: Guid locationId } asset:
                    if (!paths.TryGetValue(locationId, out var path) || asset.Location != path || asset.OriginalLocation is null)
                        Invalid("Invalid asset location.");
                    break;
                case AssetCable c:
                    Reference("assets", c.SourceId);
                    Reference("assets", c.TargetId);
                    Reference("files", c.ProjectId);
                    if (!c.Valid() || c.PortColor != null && !c.Fits(assets[c.SourceId], assets[c.TargetId]) || !cableNames.Add(c.Label.Trim()) || !ports.Add((c.SourceId, c.SourcePort.Trim().ToUpperInvariant())) ||
                        !ports.Add((c.TargetId, c.TargetPort.Trim().ToUpperInvariant()))) Invalid("Invalid cable or occupied port.");
                    break;
                case AssetRelation link:
                    Reference("assets", link.SourceId);
                    Reference("assets", link.TargetId);
                    if (link.PatchCords is not { Count: <= 256 } || link.Kind != "rackMount" && link.PatchCords.Count > 0)
                        Invalid("Invalid patch cords.");
                    if (link.Kind == "rackMount")
                    {
                        var rack = assets[link.SourceId];
                        var switchPorts = new HashSet<int>();
                        foreach (var cord in link.PatchCords!)
                            if (cord == null || !cord.Fits(rack, assets[link.TargetId]) || !switchPorts.Add(cord.SwitchPort) ||
                                !ports.Add((link.TargetId, AssetCable.Jack(cord.SwitchPort))) ||
                                !ports.Add((rack.Id, AssetCable.Jack(cord.PanelPort, cord.PanelId).ToUpperInvariant())) ||
                                !panelPorts.Add((rack.Id, cord.PanelId, cord.PanelPort))) Invalid("Invalid patch cord.");
                        if (rack.Panels.Any(p => p.FirstUnit < link.FirstUnit + link.Height && link.FirstUnit < p.FirstUnit + p.Height)) Invalid("Overlapping panel.");
                        if (rack.Type != AssetType.Rack || assets[link.TargetId].Type is AssetType.Rack or AssetType.VirtualMachine ||
                            !AssetRelation.Fits(rack.RackUnits, link.FirstUnit, link.Height, link.Face) || !mounted.Add(link.TargetId))
                            Invalid("Invalid rack mount.");
                        foreach (var face in link.Face == "both" ? new[] { "front", "rear" } : new[] { link.Face! })
                            for (var unit = link.FirstUnit!.Value; unit < link.FirstUnit + link.Height; unit++)
                                if (!units.Add((rack.Id, face, unit))) Invalid("Overlapping rack mounts.");
                    }
                    if (!AssetRelation.IsValid(link.SourceId, link.TargetId, link.Kind) ||
                        !relations.Add((link.SourceId, link.TargetId, link.Kind))) Invalid("Invalid or duplicate asset relation.");
                    break;
                case IPEntry ip: Reference("networks", ip.SubnetId); Reference("assets", ip.AssetId); break;
                case PasswordEntry password: Reference("password-folders", password.FolderId); break;
                case PasswordFolder folder: Reference("password-folders", folder.ParentId); break;
                case IAssetLinks linked:
                    if (linked is InventoryEntry e)
                    {
                        if (!InventoryService.Valid(e.Number, e.Name, e.UnitValue, e.Quantity, e.Fields) ||
                            e.Version < 1 || e.Version != e.Revisions.Count || e.AssetIds.Count > e.Quantity ||
                            e.AssetIds.Any(id => !assigned.Add(id)) || !inventoryNumbers.Add(InventoryService.Key(e.Number)) ||
                            e.Revisions.Any(r => r == null || r.Actor is null || r.AssetIds is not { Count: <= 1000 } ||
                                !InventoryService.Valid(r.Number, r.Name, r.UnitValue, r.Quantity, r.Fields)))
                            Invalid("Invalid inventory record.");
                        e.NumberKey = InventoryService.Key(e.Number);
                    }
                    if (linked is WorkTask task) Reference("projects", task.ProjectId);
                    if (linked is Plan plan)
                    {
                        // Older plans accepted repeated device IDs.
                        plan.AssetIds = plan.AssetIds.Distinct().ToList();
                        foreach (var id in plan.SubnetIds) Reference("networks", id);
                    }
                    if (linked is StoredFile file) Reference("folders", file.FolderId);
                    if (linked is StoredFile { MimeType: NetworkProjectFile.ContentType } && linked.AssetIds.Count > 0)
                        Invalid("Network projects cannot have file asset links.");
                    if (linked.AssetIds.Count > 1000) Invalid("Too many asset links.");
                    if (linked.AssetIds.Distinct().Count() != linked.AssetIds.Count) Invalid("Duplicate asset link.");
                    foreach (var id in linked.AssetIds) Reference("assets", id);
                    break;
                case Group group: foreach (var id in group.LinkedAssets) Reference("assets", id); break;
                case WarrantyItem warranty: Reference("assets", warranty.AssetId); break;
                case FileFolder folder: Reference("folders", folder.ParentFolderId); break;
                case DiagramNode node: Reference("assets", node.AssetId); break;
                case DiagramEdge edge: Reference("diagram-nodes", edge.SourceNodeId); Reference("diagram-nodes", edge.TargetNodeId); break;
            }
        }
        var folders = Records.Where(r => r.Entity is FileFolder).Select(r => (FileFolder)r.Entity).ToDictionary(f => f.Id);
        foreach (var folder in folders.Values)
        {
            var seen = new HashSet<Guid> { folder.Id };
            var parent = folder.ParentFolderId;
            while (parent is { } id)
            {
                if (!seen.Add(id) || seen.Count > 100) Invalid("Folder hierarchy is cyclic or exceeds 100 levels.");
                parent = folders[id].ParentFolderId;
            }
        }
        var passwordFolders = Records.Select(record => record.Entity).OfType<PasswordFolder>().ToDictionary(folder => folder.Id);
        if (passwordFolders.Values.Any(folder => !PasswordVaultService.ValidFolderName(folder.Name)) ||
            passwordFolders.Values.GroupBy(folder => (folder.ParentId, PasswordVaultService.ImportKey(folder.Name))).Any(group => group.Count() > 1))
            Invalid("Invalid or duplicate password folder name.");
        var checkedFolders = new HashSet<Guid>();
        foreach (var folder in passwordFolders.Values)
        {
            var visited = new HashSet<Guid>();
            for (Guid? id = folder.Id; id is { } current && !checkedFolders.Contains(current); id = passwordFolders[current].ParentId)
                if (!visited.Add(current)) Invalid("Password folder hierarchy is cyclic.");
            checkedFolders.UnionWith(visited);
        }
        var automatic = Records.Select(r => r.Entity).OfType<IPEntry>().Where(ip => ip.IsAutoManaged && ip.AssetId.HasValue);
        if (automatic.GroupBy(ip => ip.AssetId).Any(group => group.Count() > 1)) Invalid("Duplicate automatically managed asset address.");
    }

    private static void RejectDuplicateProperties(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Object)
        {
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in element.EnumerateObject())
            {
                if (!names.Add(property.Name)) Invalid("Duplicate JSON property.");
                RejectDuplicateProperties(property.Value);
            }
        }
        else if (element.ValueKind == JsonValueKind.Array)
            foreach (var item in element.EnumerateArray()) RejectDuplicateProperties(item);
    }

    public static async Task<long> CopyBoundedAsync(Stream source, Stream destination, long limit, CancellationToken token)
    {
        var buffer = new byte[81920];
        long total = 0;
        int read;
        while ((read = await source.ReadAsync(buffer, token)) != 0)
        {
            if (read > limit - total) Invalid("Archive or file exceeds its size limit.", 413);
            await destination.WriteAsync(buffer.AsMemory(0, read), token);
            total += read;
        }
        return total;
    }

    [System.Diagnostics.CodeAnalysis.DoesNotReturn]
    private static void Invalid(string message, int status = 400) => throw new ArchiveValidationException(message, status);
    public ValueTask DisposeAsync()
    {
        foreach (var path in temporaryPaths) File.Delete(path);
        return ValueTask.CompletedTask;
    }
}
