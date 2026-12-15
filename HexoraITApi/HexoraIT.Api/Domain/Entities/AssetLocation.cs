namespace HexoraITApi.Domain.Entities;

public class AssetLocation : BaseEntity
{
    public Guid? ParentId { get; set; }
    public string Name { get; set; } = "";

    // A site may skip any intermediate level. Limit traversal on untrusted imports.
    public static string? Path(Guid id, IReadOnlyDictionary<Guid, AssetLocation> places)
    {
        var names = new Stack<string>();
        var seen = new HashSet<Guid>();
        for (Guid? current = id; current is Guid key;)
        {
            if (names.Count >= 5 || !seen.Add(key) || !places.TryGetValue(key, out var place) ||
                string.IsNullOrWhiteSpace(place.Name) || place.Name != place.Name.Trim() ||
                place.Name.Length > 96 || place.Name.Contains('›') || place.Name.Any(char.IsControl))
                return null;
            names.Push(place.Name);
            current = place.ParentId;
        }
        return string.Join(" › ", names);
    }
}
