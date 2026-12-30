using System.Text.RegularExpressions;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;
using MigraDoc.Rendering;
using PdfSharp.Drawing;

namespace HexoraITApi.Application.Documentation;

public sealed partial class DocumentationPdfRenderer
{
    private sealed record Slot(RackFace Face, double Height)
    {
        public int Unit => Face.First + Face.Height - 1;
        public double GapAfter(Slot previous) => previous.Face.First > Unit + 1 ? 7 : 0;
    }
    private sealed record RackView(string Name, DocumentationRack Rack, List<Slot> Slots, int Top, int Bottom);
    private static int Pitch(DocumentationRack rack) => rack.Wires.Count > 8 ? 23 : 17;
    private static int Columns(RackFace f) => Math.Min(Math.Max(f.Ports, 1), Math.Clamp(f.Columns ?? 24, Math.Max(1, (f.Ports + 15) / 16), 24));

    private static bool AddAssetDetails(Section section, DocumentationRecord record, bool pl)
    {
        string T(string key) => DocumentationLabels.Get(key, pl);
        void Caption(string label)
        {
            var p = section.AddParagraph("", StyleNames.Heading3);
            AddWrappedText(p, Clean(label), 440, true);
        }
        if (record.Rack is { Faces.Count: > 0 } rack)
        {
            var slots = new List<Slot>();
            foreach (var face in rack.Faces.OrderByDescending(f => f.First))
            {
                int rows = (face.Ports + Columns(face) - 1) / Columns(face);
                double height = face.Organizer ? 26 : Math.Max(Math.Min(120, face.Height * 16), Math.Max(36, 18 + rows * Pitch(rack)));
                slots.Add(new(face, height));
            }
            // Only a gap between two occupied spans uses space, regardless of how many units it covers.
            double Step(int index, int start) => slots[index].Height + (index == start ? 0 : slots[index].GapAfter(slots[index-1]));
            double total = Enumerable.Range(0, slots.Count).Sum(i => Step(i, 0));
            // Each reserved row is indivisible. A full-size chassis never gets cut at a page break.
            var outside = new List<string[]>();
            for (int start = 0; start < slots.Count;)
            {
                double height = 58;
                int end = start;
                // Leave room for the location heading and asset summary before a multi-page drawing.
                var limit = start == 0 && total + height > 648 ? 490 : 648;
                while (end < slots.Count && (start == end || height + Step(end, start) <= limit))
                    height += Step(end++, start);
                var slice = slots.GetRange(start, end - start);
                var view = new RackView(record.Title, rack, slice, slice[0].Unit, slice[^1].Face.First);
                var table = section.AddTable();
                table.Tag = view;
                table.Rows.LeftIndent = Unit.Zero;
                table.AddColumn(Unit.FromPoint(470));
                var row = table.AddRow();
                row.HeightRule = RowHeightRule.Exactly;
                row.Height = Unit.FromPoint(height);
                var local = slice.Select(s => (s.Face.Device, s.Face.Panel)).ToHashSet();
                foreach (var w in rack.Wires)
                {
                    bool a = local.Contains((w.From.Device, w.From.Panel)), b = local.Contains((w.To.Device, w.To.Panel));
                    if (!a && !b || a && b && (w.Via == null || slice.Any(s => s.Face.Panel == w.Guide))) continue;
                    var label = a ? w.FromLabel : w.ToLabel;
                    var remote = a ? w.ToLabel : w.FromLabel;
                    outside.Add([label, remote + (w.Via == null ? "" : "  /  " + w.Via)]);
                }
                start = end;
            }
            if (outside.Count > 0)
            {
                Caption(T("Connections outside this view") + " · " + record.Title);
                var links = DataTable(section, [("Port", 7), ("Other endpoint", 9.6)], pl);
                foreach (var link in outside.DistinctBy(x => (x[0], x[1]))) AddDataRow(links, link);
            }
        }
        if (record.PortNotes is { Count: > 0 } notes)
        {
            Caption(T("Port notes") + " · " + record.Title);
            var table = record.Rack == null
                ? DataTable(section, [("Port", 2), ("Notes on ports", 14.6)], pl)
                : DataTable(section, [("Device", 5.2), ("Port", 1.6), ("Notes on ports", 9.8)], pl);
            foreach (var note in notes)
            {
                var text = Regex.Replace(note.Description, @"\s+", " ");
                AddDataRow(table, record.Rack == null ? [note.Number.ToString(), text] : [note.Device, note.Number.ToString(), text]);
            }
        }
        if (record.Rack?.Faces.Count is not > 0 && record.PortNotes?.Count is not > 0) return false;
        var gap = section.AddParagraph();
        gap.Format.Font.Size = 4;
        gap.Format.SpaceAfter = Unit.FromPoint(4);
        return true;
    }

    // MigraDoc handles pagination, TOC and page numbers. Draw on the measured row in vector coordinates.
    private static void DrawRackViews(PdfDocumentRenderer renderer, bool pl, CancellationToken token)
    {
        for (int page = 1; page <= renderer.PdfDocument.PageCount; page++)
        {
            token.ThrowIfCancellationRequested();
            foreach (var info in renderer.DocumentRenderer.GetRenderInfoFromPage(page) ?? [])
            {
                if (info.DocumentObject.Tag is not RackView view) continue;
                using var graphics = XGraphics.FromPdfPage(renderer.PdfDocument.Pages[page - 1]);
                var area = info.LayoutInfo.ContentArea;
                graphics.TranslateTransform(area.X.Point, area.Y.Point);
                DrawRack(graphics, view, pl);
            }
        }
    }

    private static readonly int[] CordColors = [0x0284c7, 0xea580c, 0x059669, 0x9333ea, 0xe11d48, 0x0891b2, 0xca8a04, 0x4f46e5];
    private static void DrawRack(XGraphics g, RackView view, bool pl)
    {
        const int ink = 0x1b324e, muted = 0x4d637c, white = 0xffffff, rail = 0xe5edf6;
        static XColor ColorOf(int rgb) => XColor.FromArgb(rgb >> 16, rgb >> 8 & 255, rgb & 255);
        void Fill(int color, double x, double y, double w, double h) =>
            g.DrawRectangle(new XSolidBrush(ColorOf(color)), x, y, w, h);
        var fonts = new Dictionary<(double,bool), XFont>();
        void Text(string value, double x, double y, double width, double size = 8, int color = ink, bool bold = false, bool center = false)
        {
            var text = Clean(value).Replace('\n',' ').Replace('\r',' ').Replace('\t',' ');
            if (!fonts.TryGetValue((size,bold), out var font))
                fonts[(size,bold)] = font = new XFont("Documentation Sans", size, bold ? XFontStyleEx.Bold : XFontStyleEx.Regular);
            if (g.MeasureString(text, font).Width > width)
            {
                var n = text.Length;
                while (n > 0 && g.MeasureString(text[..n] + "…", font).Width > width) n--;
                if (n > 0 && char.IsHighSurrogate(text[n-1])) n--;
                text = text[..n] + "…";
            }
            g.DrawString(text, font, new XSolidBrush(ColorOf(color)), new XRect(x,y-7,width,14), center ? XStringFormats.Center : XStringFormats.CenterLeft);
        }

        var rack = view.Rack;
        var count = rack.Wires.Count;
        var set = string.IsNullOrWhiteSpace(rack.Set) ? "" : $"  /  {rack.Set} #{rack.Position ?? 1}";
        Fill(ink,0,7,470,27);
        Text(view.Name + set,9,20,293,10,white,true);
        var range = view.Top == view.Bottom ? $"U{view.Top}" : $"U{view.Top} – U{view.Bottom}";
        Text($"{range}   /   {rack.Units}U",309,20,152,8.5,white,true,true);
        double y = 35;
        var ports = new Dictionary<RackJack,XPoint>();
        var guides = new Dictionary<Guid,double>();
        for (int i = 0; i < view.Slots.Count; i++)
        {
            var slot = view.Slots[i];
            if (i > 0) y += slot.GapAfter(view.Slots[i-1]);
            var h = slot.Height;
            var mid = y+h/2;
            Fill(rail,0,y,30,h-0.6);
            var f = slot.Face;
            for (int n = 0; n < f.Height; n++)
            {
                if (f.Height*9 > h && n != 0 && n != f.Height-1) continue;
                Text($"U{slot.Unit-n}",0,f.Height*9 > h ? y+(n==0 ? 6 : h-6) : y+(n+0.5)*h/f.Height,30,7,muted,true,true);
            }
            Fill(0xeef3fa,31,y,439,h-0.7);
            bool panel = f.Panel.HasValue;
            int stripe = f.Organizer ? muted : panel ? 0x7555b9 : f.Type == "Switch" ? 0x07877f : 0x336ac2;
            Fill(stripe,31,y,3,h-0.7);
            if (f.Organizer)
            {
                Fill(ink,40,mid-7,294,14);
                guides[f.Panel!.Value] = mid;
            }
            else
            {
                var columns = Columns(f);
                var rows = (f.Ports + columns-1)/columns;
                var group = f.Group is > 0 ? f.Group.Value : columns;
                var space = Math.Min(3.0, 29.0 / Math.Max(1, (columns-1)/group));
                var step = Math.Min(19,(294-space*((columns-1)/group))/columns);
                var start = 40 + (294 - step*columns-space*((columns-1)/group))/2;
                for (int n=0; n<f.Ports; n++)
                {
                    var col = n % columns;
                    ports[new(f.Device,f.Panel,n+1)] = new(start+(col+0.5)*step+(col/group)*space, mid+(n/columns-(rows-1)*0.5)*Pitch(rack));
                }
            }
            var x = f.Ports == 0 && !f.Organizer ? 42 : 344;
            var w = 450-x;
            Text(f.Name,x,mid-(f.Organizer ? 0 : 6),w,8,ink,true);
            if (!f.Organizer)
            {
                var type = panel ? (pl ? "Panel krosowy" : "Patch panel") : DocumentationLabels.Get(f.Type,pl);
                Text(type+(string.IsNullOrEmpty(f.Ip) ? "" : " · "+f.Ip),x,mid+6,w,7,muted);
            }
            y += h;
        }
        var connected = new Dictionary<RackJack,(int Color,int Number)>();
        for (int lane = 0; lane < rack.Wires.Count; lane++)
        {
            var wire = rack.Wires[lane];
            var hasA = ports.TryGetValue(wire.From,out var a);
            var hasB = ports.TryGetValue(wire.To,out var b);
            if (!hasA && !hasB) continue;
            var rgb = CordColors[wire.Color];
            connected[wire.From] = connected[wire.To] = (rgb,lane+1);
            var offset = (lane % 7 - 3)*1.25;
            var side = 337+offset;
            // The right rail is reserved for long runs, clear of the equipment labels.
            if (!hasA) a = new XPoint(side,b.Y+(count > 8 ? 12 : 8));
            if (!hasB) b = new XPoint(side,a.Y+(count > 8 ? 12 : 8));
            var path = new XGraphicsPath();
            if (wire.Guide is Guid guide && guides.TryGetValue(guide,out var gy))
            {
                var ry = gy+offset;
                var turn = Math.Abs(a.X-b.X)<48 ? a.X+(a.X>180 ? -58 : 58) : (a.X+b.X)/2;
                path.AddBezier(a.X,a.Y,a.X,ry,a.X,ry,turn,ry);
                path.AddBezier(turn,ry,b.X,ry,b.X,ry,b.X,b.Y);
            }
            else if (!hasA || !hasB)
            {
                var p = hasA ? a : b;
                var dy = p.Y + (count > 8 ? 12 : 8);
                path.AddBezier(p.X,p.Y,p.X,dy,p.X,dy,p.X+6,dy);
                path.AddLine(p.X+6,dy,side,dy);
            }
            else if (Math.Abs(a.Y-b.Y)>95)
            {
                var dy = Math.Sign(b.Y-a.Y)*13;
                path.AddBezier(a.X,a.Y,a.X,a.Y+dy,side,a.Y+dy,side,a.Y+2*dy);
                path.AddLine(side,a.Y+2*dy,side,b.Y-2*dy);
                path.AddBezier(side,b.Y-2*dy,side,b.Y-dy,b.X,b.Y-dy,b.X,b.Y);
            }
            else
            {
                var middle = (a.Y+b.Y)/2+offset;
                var bend = Math.Abs(a.X-b.X)<8 ? 8 : 0;
                path.AddBezier(a.X,a.Y,a.X+bend,middle,b.X+bend,middle,b.X,b.Y);
            }
            g.DrawPath(new XPen(ColorOf(white),2.6),path);
            g.DrawPath(new XPen(ColorOf(rgb),1.35),path);
            if (!hasA || !hasB) Fill(rgb,side-1.6,(hasA ? b : a).Y-1.6,3.2,3.2);
        }
        foreach (var gy in guides.Values)
            for (int i=0;i<6;i++) Fill(0x465b73,61+i*49,gy-9,6,18);
        foreach (var (key,p) in ports)
        {
            var wired = connected.TryGetValue(key,out var color);
            Fill(wired ? color.Color : 0xbbcbdc,p.X-5.3,p.Y-5.6,10.6,11.2);
            Fill(white,p.X-4.6,p.Y-4,9.2,9);
            if (wired && count > 8)
            {
                Fill(ink,p.X-5.3,p.Y+4.8,10.6,6.6);
                Text(color.Number.ToString("00"),p.X-5,p.Y+8,10,color.Number>=100 ? 4.7 : 5.4,white,true,true);
            }
            Text(key.Port.ToString(),p.X-5,p.Y+0.4,10,key.Port>=100 ? 4.7 : 6.3,ink,wired,true);
        }
        Text(pl ? $"Urządzenia i panele: {rack.Faces.Count(f=>!f.Organizer)}     /     Przewody: {count}" :
            $"Devices and panels: {rack.Faces.Count(f=>!f.Organizer)}     /     Cables: {count}",0,y+9,228,7.4,muted);
        var legend = count > 8
            ? (pl ? "Pod numerem portu podano numer przewodu na rysunku" : "The number below a port identifies its cable in this view")
            : (pl ? "Kolorowa ramka oznacza port z przewodem" : "A colored outline marks a cabled port");
        if (count > 0) Text(legend,212,y+9,258,7.4,muted);
    }
}
