using System.Text.RegularExpressions;
using MigraDoc.DocumentObjectModel;
using MigraDoc.Rendering;
using MigraDoc.DocumentObjectModel.Tables;
using PdfSharp.Fonts;
using PdfSharp.Drawing;

namespace HexoraITApi.Application.Documentation;

public interface IDocumentationPdfRenderer
{
    Task<byte[]> RenderAsync(DocumentationSnapshot snapshot, CancellationToken token = default);
}

public sealed partial class DocumentationPdfRenderer : IDocumentationPdfRenderer
{
    private static readonly SemaphoreSlim RenderSlots = new(2);
    private static readonly Lazy<bool> Fonts = new(() => { GlobalFontSettings.FontResolver ??= new EmbeddedDocumentationFonts(); return true; });

    public Task<byte[]> RenderAsync(DocumentationSnapshot snapshot, CancellationToken token = default) =>
        RenderAsync(() => BuildDocument(snapshot), token, snapshot);

    private static async Task<byte[]> RenderAsync(Func<Document> build, CancellationToken token, DocumentationSnapshot? snapshot = null)
    {
        await RenderSlots.WaitAsync(token);
        try
        {
            _ = Fonts.Value;
            token.ThrowIfCancellationRequested();
            var document = build();
            var renderer = new PdfDocumentRenderer { Document = document };
            renderer.RenderDocument();
            if (snapshot != null && snapshot.Sections.Any(s => s.Records.Any(r => r.Rack != null)))
                DrawRackViews(renderer, snapshot.Options.Language == "pl", token);
            token.ThrowIfCancellationRequested();
            using var output = new MemoryStream();
            renderer.PdfDocument.Save(output, false);
            return output.ToArray();
        }
        finally { RenderSlots.Release(); }
    }

    private static void SetStyles(Document document)
    {
        var normal = document.Styles[StyleNames.Normal]!;
        normal.Font.Name = "Documentation Sans";
        normal.Font.Size = 10;
        normal.Font.Color = Color.FromRgb(35, 48, 68);
        normal.ParagraphFormat.SpaceAfter = Unit.FromPoint(5);
        normal.ParagraphFormat.LineSpacingRule = LineSpacingRule.Multiple;
        normal.ParagraphFormat.LineSpacing = 1.2;
        foreach (var (name, size) in new[] { (StyleNames.Heading1, 21), (StyleNames.Heading2, 12), (StyleNames.Heading3, 10) })
        {
            var style = document.Styles[name]!;
            style.Font.Name = "Documentation Sans";
            style.Font.Size = size;
            style.Font.Bold = true;
            style.Font.Color = Color.FromRgb(37, 77, 145);
            style.ParagraphFormat.KeepWithNext = true;
            style.ParagraphFormat.SpaceBefore = Unit.FromPoint(name == StyleNames.Heading1 ? 18 : 12);
            style.ParagraphFormat.SpaceAfter = Unit.FromPoint(8);
        }
        var muted = document.AddStyle("Muted", StyleNames.Normal);
        muted.Font.Size = 8.5;
        muted.Font.Color = Color.FromRgb(82, 98, 120);
    }

    public Document BuildDocument(DocumentationSnapshot snapshot)
    {
        _ = Fonts.Value;
        var pl = snapshot.Options.Language == "pl";
        string T(string key) => DocumentationLabels.Get(key, pl);
        var document = new Document();
        document.Info.Title = string.IsNullOrWhiteSpace(snapshot.Options.Title) ? T("Organization documentation") : Clean(snapshot.Options.Title);
        document.Info.Author = Clean(snapshot.PreparedBy);
        document.Info.Subject = Clean(snapshot.OrganizationName);
        SetStyles(document);
        var cover = Page(document, snapshot, false);
        var brand = cover.AddParagraph("HEXORAIT");
        brand.Format.Font.Size = 12;
        brand.Format.Font.Bold = true;
        brand.Format.Font.Color = Color.FromRgb(37, 99, 235);
        brand.Format.Borders.Bottom.Width = Unit.FromPoint(2);
        brand.Format.Borders.Bottom.Color = Color.FromRgb(79, 70, 229);
        brand.Format.Borders.Distance = Unit.FromPoint(12);
        brand.Format.SpaceAfter = Unit.FromCentimeter(3);
        var title = cover.AddParagraph(document.Info.Title);
        title.Format.Font.Size = 32;
        title.Format.Font.Color = Color.FromRgb(25, 39, 63);
        title.Format.Font.Bold = true;
        title.Format.SpaceAfter = Unit.FromCentimeter(0.7);
        var company = cover.AddParagraph(Clean(snapshot.OrganizationName));
        company.Format.Font.Size = 19;
        company.Format.Font.Color = Color.FromRgb(37, 99, 235);
        company.Format.SpaceAfter = Unit.FromCentimeter(1.2);
        foreach (var (label, value) in new[] {
            ("Generated", snapshot.GeneratedAt.ToString("yyyy-MM-dd HH:mm 'UTC'")),
            ("Prepared by", snapshot.PreparedBy), ("Recipient", snapshot.Options.Recipient) })
        {
            if (string.IsNullOrWhiteSpace(value)) continue;
            var row = cover.AddParagraph(); row.AddFormattedText(T(label) + ": ", TextFormat.Bold); row.AddText(Clean(value));
        }
        if (snapshot.Description.Length > 0) AddContent(cover, snapshot.Description);
        var scope = cover.AddParagraph($"{(pl ? "Liczba sekcji" : "Sections")}: {snapshot.Sections.Count}    ·    {(pl ? "Liczba pozycji" : "Entries")}: {snapshot.Sections.Sum(s => s.Records.Count)}");
        scope.Format.SpaceBefore = Unit.FromPoint(18);
        scope.Format.Font.Bold = true;
        if (snapshot.Options.IncludeSecrets)
        {
            var warning = cover.AddParagraph(T("Sensitive data: this report includes passwords or license keys."));
            warning.Format.SpaceBefore = Unit.FromPoint(16);
            warning.Format.Font.Bold = true;
            warning.Format.Font.Color = Color.FromRgb(153, 55, 16);
            warning.Format.Shading.Color = Color.FromRgb(255, 242, 222);
        }
        if (snapshot.Sections.Any(section => section.Key == "private-notes")) cover.AddParagraph(T("Personal notes: only notes belonging to the report author are included."), "Muted");
        var contents = Page(document, snapshot);
        contents.AddParagraph(T("Contents"), StyleNames.Heading1).Format.SpaceBefore = Unit.Zero;
        for (var i = 0; i < snapshot.Sections.Count; i++)
        {
            var entry = snapshot.Sections[i];
            var row = contents.AddParagraph();
            row.Format.SpaceAfter = Unit.FromPoint(10);
            row.Format.TabStops.AddTabStop(Unit.FromCentimeter(16.4), TabAlignment.Right, TabLeader.Dots);
            row.AddHyperlink($"section-{i}", HyperlinkType.Bookmark).AddText($"{i + 1:00}  {T(entry.Key)} ({entry.Records.Count})");
            row.AddTab();
            row.AddPageRefField($"section-{i}");
        }
        var section = Page(document, snapshot);
        for (var i = 0; i < snapshot.Sections.Count; i++)
        {
            var source = snapshot.Sections[i];
            var heading = section.AddParagraph($"{i + 1:00}  {T(source.Key)}", StyleNames.Heading1);
            heading.AddBookmark($"section-{i}");
            if (i > 0 && source.Key == "knowledge" && source.Records.Any(r => r.Texts.Count > 0))
                heading.Format.PageBreakBefore = true;
            if (i == 0 || heading.Format.PageBreakBefore) heading.Format.SpaceBefore = Unit.Zero;
            if (source.Key is "files" or "networks")
            {
                var description = section.AddParagraph(DocumentationLabels.SectionDescription(source.Key, pl), "Muted");
                description.Format.KeepWithNext = true;
            }
            if (source.Records.Count == 0) section.AddParagraph(T("No records in the selected scope."));
            if (source.Key == "assets" && source.Records.Count > 0)
            {
                var comparer = StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo(snapshot.Options.Language), true);
                foreach (var group in source.Records.GroupBy(r => r.Location ?? "", comparer)
                    .OrderBy(g => g.Key.Length == 0).ThenBy(g => g.Key, comparer))
                {
                    var locationHeading = section.AddParagraph("", StyleNames.Heading2);
                    var name = group.Key.Length == 0 ? T("No location") : group.Key;
                    AddWrappedText(locationHeading, Clean($"{name}   ·   {group.Count()}"), 440, true, 12);
                    AddRecords(section, new(source.Key, group.ToList()), pl);
                }
            }
            else AddRecords(section, source, pl);
        }
        return document;
    }

    private static readonly Color CardBackground = Color.FromRgb(245, 247, 252);
    private static readonly Color CardBorder = Color.FromRgb(217, 225, 238);

    // MigraDoc cannot split a row. Long notes and procedures use flowing paragraphs instead.
    private static bool FitsRow(DocumentationRecord record) =>
        record.Addresses is null && record.Fields.Count <= 16 && record.Title.Length <= 200 &&
        record.Title.Length + record.Fields.Sum(f => f.Label.Length + f.Value.Length) +
            record.Texts.Sum(t => t.Label.Length + t.Content.Length) <= 570 &&
        record.Fields.All(f => !f.Value.Contains('\n') && f.Value.Length <= 200) &&
        record.Texts.All(t => t.Label == "Notes" && !t.Content.Contains('\n') && t.Content.Length <= 120);

    private static void AddRecords(Section section, DocumentationSection source, bool pl)
    {
        bool secrets = source.Key == "passwords" && source.Records.Any(r => r.Fields.Any(f => f.Label == "Password"));
        (string Label, double Weight)[] columns = source.Key switch
        {
            "passwords" => [("Account", 5), ("Login", 6), (secrets ? "Password" : "Details", 5.6)],
            "assets" => [("Device", 4.7), ("Network and identifiers", 5.1), ("Details", 6.8)],
            "services" => [("Service and provider", 5), ("Dates", 5.3), ("Details", 6.3)],
            "inventory" => [("Register", 5), ("Assets", 5.5), ("Details", 6.1)],
            "stocktakes" => [("Device", 5), ("Location", 5), ("Verification", 6.6)],
            "locations" => [("Location", 7), ("Details", 9.6)],
            _ => [("Name", 5.2), ("Details", 11.4)]
        };
        Table? table = null;
        var alternate = false;
        foreach (var record in source.Records)
        {
            if (source.Key != "passwords" && !FitsRow(record))
            {
                table = null;
                alternate = false;
                AddExpandedRecord(section, record, pl);
                AddAssetDetails(section, record, pl);
                continue;
            }
            table ??= DataTable(section, columns, pl);
            var firstRow = table.Rows.Count;
            var background = alternate ? CardBackground : Colors.White;
            alternate = !alternate;
            var offsets = new int[columns.Length];
            var used = new int[columns.Length];
            void Line(int index, string value, string? label = null, bool bold = false)
            {
                value = Clean(value);
                if (source.Key != "passwords")
                {
                    Write(index, value, label, bold);
                    return;
                }

                // MigraDoc paginates between rows only. Bound each column independently so
                // a long note never pushes the login or password out of the account's first row.
                foreach (var part in AccountParts(value))
                {
                    var cost = part.Length + 24 * (1 + part.Count(c => c == '\n'));
                    if (used[index] > 0 && used[index] + cost > 480)
                    {
                        offsets[index]++;
                        used[index] = 0;
                    }
                    Write(index, part, label, bold);
                    used[index] += cost;
                    label = null;
                }
            }
            void Write(int index, string value, string? label, bool bold)
            {
                var target = firstRow + offsets[index];
                if (target == table.Rows.Count)
                {
                    var row = table.AddRow();
                    for (var i = 0; i < columns.Length; i++)
                    {
                        row[i].Shading.Color = background;
                        row[i].Borders.Bottom.Width = Unit.FromPoint(.5);
                        row[i].Borders.Bottom.Color = CardBorder;
                    }
                }
                var p = table.Rows[target][index].AddParagraph();
                p.Format.Font.Size = 9;
                p.Format.SpaceAfter = Unit.FromPoint(2);
                p.Format.Font.Bold = bold;
                if (label != null)
                {
                    var prefix = p.AddFormattedText(DocumentationLabels.Get(label, pl) + ": ");
                    prefix.Font.Color = Color.FromRgb(80, 99, 126);
                    prefix.Font.Size = 8;
                }
                AddWrappedText(p, value, table.Columns[index].Width.Point - 13, bold, 9);
            }
            Line(0, record.Title, bold: true);
            foreach (var f in record.Fields)
            {
                var column = (source.Key, f.Label) switch
                {
                    ("passwords", "Category" or "Folder") => 0,
                    ("passwords", "Username") => 1,
                    ("passwords", "Updated") when secrets => 1,
                    ("assets", "Type" or "Inventory number" or "Device status") => 0,
                    ("assets", "Location" or "IP address" or "Serial number") => 1,
                    ("services", "Service type" or "Vendor" or "Billing period") => 0,
                    ("services", "Start date" or "End date" or "Renewal date" or "Cancellation deadline" or "Auto-renewal") => 1,
                    ("inventory", "Inventory number") => 0,
                    ("inventory", "Assets") => 1,
                    ("stocktakes", "Stocktake" or "Device ID") => 0,
                    ("stocktakes", "Location" or "Found at") => 1,
                    _ => columns.Length - 1
                };
                var plain = (source.Key, f.Label) is ("passwords", "Username" or "Category" or "Password") or
                    ("assets", "Type" or "IP address" or "Location") or ("services", "Service type" or "Vendor") or
                    ("inventory", "Assets") or ("stocktakes", "Result");
                Line(column, FieldValue(f, pl), plain ? null : f.Label);
            }
            foreach (var text in record.Texts)
                Line(secrets ? 1 : columns.Length - 1, text.Content, text.Label);
            if (AddAssetDetails(section, record, pl))
            {
                table = null;
                alternate = false;
            }
        }
    }

    // Reserve room for the login and update date above the note. Treat an explicit
    // newline like a full line of text in the narrow table columns.
    private static IEnumerable<string> AccountParts(string value)
    {
        value = value.ReplaceLineEndings("\n");
        var start = 0;
        var cost = 0;
        var space = -1;
        for (var i = 0; i < value.Length; i++)
        {
            if (char.IsWhiteSpace(value[i])) space = i;
            cost += value[i] == '\n' ? 24 : 1;
            if (cost < 320 || i == value.Length - 1) continue;
            var end = space > start + (i - start) / 2 ? space + 1 : i + 1;
            if (char.IsHighSurrogate(value[end - 1])) end--;
            yield return value[start..end];
            start = end;
            i = end - 1;
            cost = 0;
        }
        yield return value[start..];
    }

    private static Table DataTable(Section section, (string Label, double Weight)[] columns, bool pl)
    {
        var table = section.AddTable();
        table.Rows.LeftIndent = Unit.Zero;
        table.TopPadding = table.BottomPadding = Unit.FromPoint(6);
        table.LeftPadding = table.RightPadding = Unit.FromPoint(5);
        var total = columns.Sum(column => column.Weight);
        foreach (var column in columns) table.AddColumn(Unit.FromCentimeter(16.6 * column.Weight / total));
        var header = AddDataRow(table, columns.Select(column => DocumentationLabels.Get(column.Label, pl)).ToArray(), true);
        header.HeadingFormat = true;
        return table;
    }

    private static Row AddDataRow(Table table, string[] values, bool header = false)
    {
        var row = table.AddRow();
        for (var i = 0; i < values.Length; i++)
        {
            var cell = row[i];
            cell.Shading.Color = header ? Color.FromRgb(37, 77, 145) : row.Index % 2 == 0 ? CardBackground : Colors.White;
            cell.Borders.Bottom.Color = CardBorder;
            cell.Borders.Bottom.Width = Unit.FromPoint(0.5);
            var paragraph = cell.AddParagraph();
            paragraph.Format.SpaceAfter = Unit.Zero;
            paragraph.Format.Font.Size = 9;
            paragraph.Format.Font.Bold = header || i == 0;
            if (header) paragraph.Format.Font.Color = Colors.White;
            AddWrappedText(paragraph, Clean(values[i].Length == 0 ? "—" : values[i]), table.Columns[i].Width.Point - 11, header || i == 0, 9);
        }
        return row;
    }

    private static string FieldValue(DocumentationField field, bool pl) =>
        field.Translate ? DocumentationLabels.Get(field.Value, pl) : field.Value;

    private static void AddField(Func<Paragraph> addParagraph, DocumentationField field, bool pl, double width)
    {
        var paragraph = addParagraph();
        paragraph.Format.SpaceAfter = Unit.FromPoint(4);
        paragraph.AddFormattedText(DocumentationLabels.Get(field.Label, pl) + ": ", TextFormat.Bold);
        var secret = field.Label is "Password" or "License key";
        if (secret) paragraph.Format.Shading.Color = Color.FromRgb(229, 234, 247);
        AddWrappedText(paragraph, Clean(FieldValue(field, pl)), width);
    }

    private static void AddExpandedRecord(Section section, DocumentationRecord record, bool pl)
    {
        var title = section.AddParagraph("", StyleNames.Heading2);
        AddWrappedText(title, Clean(record.Title), 360, true);
        foreach (var field in record.Fields) AddField(() => section.AddParagraph(), field, pl, 415);
        foreach (var text in record.Texts)
        {
            section.AddParagraph(DocumentationLabels.Get(text.Label, pl), StyleNames.Heading3);
            AddContent(section, text.Content);
        }
        if (record.Addresses is not { Count: > 0 } addresses) return;
        section.AddParagraph(DocumentationLabels.Get("Address assignments", pl), StyleNames.Heading3);
        var columns = new List<(string Label, double Weight)> { ("IP address", 3.5) };
        var hasLabels = addresses.Any(address => !string.IsNullOrWhiteSpace(address.Label));
        if (hasLabels) columns.Add(("Assignment", 5.5));
        columns.Add(("Status", 2.6));
        var table = DataTable(section, columns.ToArray(), pl);
        foreach (var address in addresses)
        {
            var status = DocumentationLabels.Get(address.Status, pl);
            AddDataRow(table, hasLabels ? [address.Ip, address.Label, status] : [address.Ip, status]);
        }
        foreach (var address in addresses)
        {
            if (string.IsNullOrWhiteSpace(address.Notes) && string.IsNullOrWhiteSpace(address.Details)) continue;
            section.AddParagraph($"{DocumentationLabels.Get("IP notes", pl)} · {address.Ip}", StyleNames.Heading3);
            if (!string.IsNullOrWhiteSpace(address.Notes)) AddContent(section, address.Notes);
            if (!string.IsNullOrWhiteSpace(address.Details)) AddContent(section, address.Details, literal: true);
        }
    }

    private static Section Page(Document document, DocumentationSnapshot snapshot, bool header = true) =>
        Page(document, header ? snapshot.OrganizationName : null, snapshot.Options.IncludeSecrets, snapshot.Options.Language == "pl");

    private static Section Page(Document document, string? heading, bool confidential, bool pl)
    {
        var section = document.AddSection();
        section.PageSetup.PageFormat = PageFormat.A4;
        section.PageSetup.TopMargin = Unit.FromCentimeter(2.2);
        section.PageSetup.BottomMargin = Unit.FromCentimeter(2.2);
        section.PageSetup.LeftMargin = Unit.FromCentimeter(2.2);
        section.PageSetup.RightMargin = Unit.FromCentimeter(2.2);
        section.Headers.Primary = new HeaderFooter();
        section.Footers.Primary = new HeaderFooter();
        if (heading != null)
        {
            var title = section.Headers.Primary.AddParagraph(Clean(heading));
            title.Style = "Muted";
            title.Format.Borders.Bottom.Width = Unit.FromPoint(0.5);
            title.Format.Borders.Bottom.Color = Color.FromRgb(220, 226, 235);
        }
        var footer = section.Footers.Primary.AddParagraph();
        footer.Style = "Muted";
        footer.Format.Alignment = ParagraphAlignment.Right;
        if (confidential)
            footer.AddFormattedText(DocumentationLabels.Get("Confidential", pl) + "   ·   ", TextFormat.Bold);
        footer.AddText("HexoraIT  ·  ");
        footer.AddPageField(); footer.AddText(" / "); footer.AddNumPagesField();
        return section;
    }

    private static void AddContent(Section section, string content, bool literal = false) =>
        AddContent(() => section.AddParagraph(), content, literal);

    private static void AddContent(Func<Paragraph> addParagraph, string content, bool literal = false, double width = 446)
    {
        var code = false;
        foreach (var rawLine in Clean(content).Replace("\r", "").Split('\n'))
        {
            if (!literal && rawLine.TrimStart().StartsWith("```")) { code = !code; continue; }
            if (rawLine.Length == 0) { addParagraph().Format.SpaceAfter = Unit.FromPoint(2); continue; }
            var line = rawLine;
            var paragraph = addParagraph();
            if (literal) { AddWrappedText(paragraph, line, width); continue; }
            if (code) { paragraph.Format.Font.Size = 8; paragraph.Format.Shading.Color = Color.FromRgb(242, 245, 250); AddWrappedText(paragraph, line, width); continue; }
            if (line.StartsWith('#')) { line = line.TrimStart('#', ' '); paragraph.Format.Font.Bold = true; paragraph.Format.SpaceBefore = Unit.FromPoint(8); paragraph.Format.KeepWithNext = true; }
            if (line.StartsWith("- ") || line.StartsWith("* ")) line = "• " + line[2..];
            var offset = 0;
            foreach (Match match in BoldMarkup().Matches(line))
            {
                AddWrappedText(paragraph, line[offset..match.Index], width);
                var bold = paragraph.AddFormattedText();
                bold.Bold = true;
                // Keep Markdown emphasis while allowing oversized tokens to wrap.
                var emphasized = match.Groups[1].Value;
                foreach (var part in WrapTokens(emphasized, width, true))
                    if (part is null) bold.AddLineBreak(); else bold.AddText(part);
                offset = match.Index + match.Length;
            }
            AddWrappedText(paragraph, line[offset..], width);
        }
    }
    private static void AddWrappedText(Paragraph paragraph, string value, double width = 446, bool bold = false, double fontSize = 10)
    {
        foreach (var part in WrapTokens(value, width, bold, fontSize))
            if (part is null) paragraph.AddLineBreak(); else paragraph.AddText(part);
    }

    // Break only overlong tokens, measuring the embedded font rather than guessing by character count.
    // Line breaks are layout elements; the original value is neither shortened nor decorated with hyphens.
    private static IEnumerable<string?> WrapTokens(string value, double width, bool bold, double fontSize = 10)
    {
        var tokens = width < 300 ? NarrowToken() : LongToken();
        if (!tokens.IsMatch(value)) { yield return value; yield break; }
        using var graphics = XGraphics.CreateMeasureContext(new XSize(1000, 1000), XGraphicsUnit.Point, XPageDirection.Downwards);
        var font = new XFont("Documentation Sans", fontSize, bold ? XFontStyleEx.Bold : XFontStyleEx.Regular);
        var offset = 0;
        foreach (Match match in tokens.Matches(value))
        {
            yield return value[offset..match.Index];
            var token = match.Value;
            var start = 0;
            while (start < token.Length)
            {
                var low = 1;
                var high = Math.Min(token.Length - start, 256);
                while (low < high)
                {
                    var middle = (low + high + 1) / 2;
                    if (graphics.MeasureString(token.Substring(start, middle), font).Width <= width) low = middle;
                    else high = middle - 1;
                }
                if (start + low < token.Length && char.IsHighSurrogate(token[start + low - 1])) low--;
                if (low == 0) low = 2;
                yield return token.Substring(start, low);
                start += low;
                if (start < token.Length) yield return null;
            }
            offset = match.Index + match.Length;
        }
        yield return value[offset..];
    }
    [GeneratedRegex(@"\S{8,}", RegexOptions.CultureInvariant)] private static partial Regex NarrowToken();
    [GeneratedRegex(@"\S{25,}", RegexOptions.CultureInvariant)] private static partial Regex LongToken();
    private static string Clean(string value) => new(value.Where(c => !char.IsControl(c) || c is '\n' or '\r' or '\t').ToArray());
    [GeneratedRegex(@"\*\*(.+?)\*\*", RegexOptions.CultureInvariant)] private static partial Regex BoldMarkup();
}

internal sealed class EmbeddedDocumentationFonts : IFontResolver
{
    private static readonly Lazy<byte[]> Regular = new(() => Load("DejaVuSans.ttf"));
    private static readonly Lazy<byte[]> Bold = new(() => Load("DejaVuSans-Bold.ttf"));
    public FontResolverInfo ResolveTypeface(string familyName, bool bold, bool italic) => new(bold ? "documentation-bold" : "documentation-regular", false, italic);
    public byte[] GetFont(string faceName) => faceName == "documentation-bold" ? Bold.Value : Regular.Value;
    private static byte[] Load(string name)
    {
        var assembly = typeof(EmbeddedDocumentationFonts).Assembly;
        using var stream = assembly.GetManifestResourceStream(assembly.GetManifestResourceNames().Single(path => path.EndsWith('.' + name, StringComparison.Ordinal)))!;
        using var memory = new MemoryStream(); stream.CopyTo(memory); return memory.ToArray();
    }
}
