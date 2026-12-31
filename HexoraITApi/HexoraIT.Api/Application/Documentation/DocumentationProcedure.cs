using HexoraITApi.Domain.Dtos;
using MigraDoc.DocumentObjectModel;

namespace HexoraITApi.Application.Documentation;

public sealed partial class DocumentationPdfRenderer
{
    public static Task<byte[]> RenderProcedureAsync(KnowledgeArticleDto article, bool pl, CancellationToken token) =>
        RenderAsync(() =>
        {
            var document = new Document();
            SetStyles(document);
            var steps = article.Steps!;
            document.Info.Title = Clean(article.Title);
            var heading = pl ? "Instrukcja krok po kroku" : "Step-by-step guide";
            var section = Page(document, $"HEXORAIT    /    {heading}    ·    v{article.Version}", false, pl);
            var title = section.AddParagraph();
            title.Style = StyleNames.Heading1;
            title.Format.SpaceBefore = Unit.Zero;
            AddWrappedText(title, document.Info.Title, 456, true, 21);
            var state = article.State == "pending" ? (pl ? "Oczekuje na zatwierdzenie" : "Awaiting approval")
                : DocumentationLabels.Get(article.State, pl);
            var count = pl ? "Liczba kroków" : "Steps";
            var date = article.UpdatedAt == default ? "" : $"    ·    {article.UpdatedAt:yyyy-MM-dd}";
            var meta = section.AddParagraph($"{state}{date}    ·    {count}  {steps.Count}", "Muted");
            meta.Format.KeepWithNext = true;
            meta.Format.SpaceAfter = Unit.FromPoint(16);

            var table = section.AddTable();
            table.Rows.LeftIndent = Unit.Zero;
            table.TopPadding = table.BottomPadding = Unit.FromPoint(11);
            table.LeftPadding = table.RightPadding = Unit.FromPoint(10);
            table.AddColumn(Unit.FromPoint(50));
            table.AddColumn(Unit.FromPoint(415));
            for (var i = 0; i < steps.Count; i++)
            {
                token.ThrowIfCancellationRequested();
                var step = steps[i];
                var row = table.AddRow();
                row.Borders.Bottom.Width = Unit.FromPoint(1);
                row.Borders.Bottom.Color = CardBorder;
                row[0].Shading.Color = Color.FromRgb(37, 77, 145);
                var number = row[0].AddParagraph($"{i + 1:00}");
                number.Format.Alignment = ParagraphAlignment.Center;
                number.Format.Font.Bold = true;
                number.Format.Font.Size = 12;
                number.Format.Font.Color = Colors.White;
                number.Format.SpaceAfter = Unit.Zero;
                row[1].Shading.Color = i % 2 == 0 ? CardBackground : Colors.White;
                var instruction = row[1].AddParagraph();
                instruction.Format.Font.Size = 11;
                instruction.Format.SpaceAfter = Unit.Zero;
                AddWrappedText(instruction, Clean(step.Instruction.ReplaceLineEndings(" ").Replace('\t', ' ')), 390, false, 11);
                if (string.IsNullOrWhiteSpace(step.Responsible)) continue;
                var contact = row[1].AddParagraph();
                contact.Format.SpaceBefore = Unit.FromPoint(6);
                contact.Format.SpaceAfter = Unit.Zero;
                contact.Format.Font.Color = Color.FromRgb(37, 77, 145);
                contact.AddFormattedText(pl ? "Kontakt   " : "Contact   ", TextFormat.Bold);
                AddWrappedText(contact, Clean(step.Responsible.ReplaceLineEndings(" ").Replace('\t', ' ')), 320);
            }
            return document;
        }, token);
}
