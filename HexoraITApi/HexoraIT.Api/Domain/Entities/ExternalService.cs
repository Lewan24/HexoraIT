namespace HexoraITApi.Domain.Entities;

public sealed record ExternalService(string Kind, string Billing, DateOnly? NoticeDate = null, DateOnly? RenewalDate = null,
    string? Registrar = null, string? Dns = null, string? Issuer = null, string? Domains = null, string? Installations = null,
    Guid? AssetId = null, Guid? ArticleId = null, Guid? PasswordId = null, Guid? LicenseId = null)
{
    public bool Valid(DateOnly end) =>
        Kind is "Domain" or "Certificate" or "Hosting" or "Subscription" &&
        Billing is "Monthly" or "Quarterly" or "Yearly" or "Other" &&
        !(NoticeDate > end || RenewalDate > end) &&
        Registrar is not { Length: > 200 } && Issuer is not { Length: > 200 } &&
        Dns is not { Length: > 2000 } && Domains is not { Length: > 2000 } && Installations is not { Length: > 2000 };
}

public sealed record ServiceRenewal(DateTime At, DateOnly OldEnd, DateOnly NewEnd, decimal OldCost, decimal NewCost,
    string OldCurrency, string NewCurrency);
