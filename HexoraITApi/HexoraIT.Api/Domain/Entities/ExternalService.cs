namespace HexoraITApi.Domain.Entities;

public sealed record ExternalService(string Kind, string Billing, DateOnly? NoticeDate = null, DateOnly? RenewalDate = null,
    string? Registrar = null, string? Dns = null, string? Issuer = null, string? Domains = null, string? Installations = null,
    Guid? AssetId = null, Guid? ArticleId = null, Guid? PasswordId = null, Guid? LicenseId = null, bool Scheduled = false, int? IntervalDays = null)
{
    public DateOnly? NextDate(DateOnly start, DateOnly after)
    {
        if (start == default) return null;
        try
        {
            if (Billing == "Other")
            {
                if (IntervalDays is not (>= 1 and <= 36500)) return null;
                var days = IntervalDays.Value;
                return start.AddDays(Math.Max(1, (after.DayNumber - start.DayNumber) / days + 1) * days);
            }
            var months = Billing switch { "Monthly" => 1, "Quarterly" => 3, "Yearly" => 12, _ => 0 };
            if (months == 0) return null;
            var elapsed = (after.Year - start.Year) * 12 + after.Month - start.Month;
            var offset = Math.Max(1, elapsed / months) * months;
            var due = start.AddMonths(offset);
            return due > after ? due : start.AddMonths(offset + months);
        }
        catch (ArgumentOutOfRangeException) { return null; }
    }

    public bool Valid(DateOnly end) =>
        Kind is "Domain" or "Certificate" or "Hosting" or "Subscription" &&
        Billing is "Monthly" or "Quarterly" or "Yearly" or "Other" &&
        !(NoticeDate > end || RenewalDate > end) &&
        Registrar is not { Length: > 200 } && Issuer is not { Length: > 200 } &&
        Dns is not { Length: > 2000 } && Domains is not { Length: > 2000 } && Installations is not { Length: > 2000 };
}

public sealed record ServiceRenewal(DateTime At, DateOnly OldEnd, DateOnly NewEnd, decimal OldCost, decimal NewCost,
    string OldCurrency, string NewCurrency, DateOnly? PaidOn = null);
