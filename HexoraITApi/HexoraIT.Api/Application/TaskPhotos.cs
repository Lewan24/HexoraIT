using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using HexoraITApi.Infrastructure;
using PdfSharp.Drawing;

namespace HexoraITApi.Application;

internal static class TaskPhotos
{
    internal static bool Apply(AppDbContext db, WorkTask task, List<TaskPhotoChange>? changes) =>
        Apply(db, task.PhotoIds, changes, ids => task.PhotoIds = ids,
            c => new TaskPhoto { TaskId = task.Id, Id = c.Id, Content = c.Content ?? [] });

    internal static bool Apply(AppDbContext db, Incident incident, List<TaskPhotoChange>? changes) =>
        Apply(db, incident.PhotoIds, changes, ids => incident.PhotoIds = ids,
            c => new IncidentPhoto { IncidentId = incident.Id, Id = c.Id, Content = c.Content ?? [] });

    internal static bool Apply(AppDbContext db, Asset asset, List<TaskPhotoChange> changes) =>
        Apply(db, asset.PhotoIds, changes, ids => asset.PhotoIds = ids,
            c => new AssetPhoto { AssetId = asset.Id, Id = c.Id, Content = c.Content ?? [] });

    private static bool Apply(AppDbContext db, List<Guid> existing, List<TaskPhotoChange>? changes,
        Action<List<Guid>> update, Func<TaskPhotoChange, object> create)
    {
        if (changes is null or { Count: 0 }) return true;
        if (changes.Count > 10 || changes.Any(c => c is null || c.Id == Guid.Empty)
            || changes.Select(c => c.Id).Distinct().Count() != changes.Count) return false;

        var ids = existing.ToList();
        foreach (var change in changes)
        {
            if (change.Content is null)
            {
                if (!ids.Remove(change.Id)) return false;
            }
            else
            {
                if (ids.Contains(change.Id) || !IsPhoto(change.Content)) return false;
                ids.Add(change.Id);
            }
        }
        if (ids.Count > 5) return false;
        foreach (var change in changes)
        {
            var photo = create(change);
            if (change.Content is null) db.Remove(photo);
            else db.Add(photo);
        }
        update(ids);
        return true;
    }

    private static bool IsPhoto(byte[] bytes)
    {
        if (bytes.Length is < 32 or > 2_000_000 || bytes[0] != 0xff || bytes[1] != 0xd8 ||
            bytes[2] != 0xff || bytes[^2] != 0xff || bytes[^1] != 0xd9) return false;
        try
        {
            using var stream = new MemoryStream(bytes, writable: false);
            using var image = XImage.FromStream(stream);
            return image.PixelWidth is > 0 and <= 2000 && image.PixelHeight is > 0 and <= 2000;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { return false; }
    }
}
