using HexoraITApi.Domain.Dtos;
using HexoraITApi.Domain.Entities;
using Riok.Mapperly.Abstractions;

namespace HexoraITApi.Domain;

// Write DTOs intentionally omit server-managed fields. Read DTOs expose only their declared fields.
[Mapper(RequiredMappingStrategy = RequiredMappingStrategy.None, UseDeepCloning = true)]
public sealed partial class AppMapper
{
    public partial OrganizationDto ToDto(Organization source);
    [MapperIgnoreTarget(nameof(Organization.HiddenModules))]
    public partial Organization Create(CreateOrganizationDto source);
    public partial void Update(UpdateOrganizationDto source, Organization target);

    public partial AssetDto ToDto(Asset source);
    public partial IQueryable<AssetDto> Project(IQueryable<Asset> query);
    [MapperIgnoreTarget(nameof(Asset.Specifications))]
    [MapperIgnoreTarget(nameof(Asset.LocationId))]
    [MapperIgnoreTarget(nameof(Asset.OriginalLocation))]
    [MapperIgnoreTarget(nameof(Asset.TechnicalOwner))]
    [MapperIgnoreTarget(nameof(Asset.Criticality))]
    public partial Asset Create(CreateAssetDto source);
    [MapperIgnoreTarget(nameof(Asset.Specifications))]
    [MapperIgnoreTarget(nameof(Asset.LocationId))]
    [MapperIgnoreTarget(nameof(Asset.OriginalLocation))]
    [MapperIgnoreTarget(nameof(Asset.TechnicalOwner))]
    [MapperIgnoreTarget(nameof(Asset.Criticality))]
    public partial void Update(UpdateAssetDto source, Asset target);

    public partial PasswordListDto ToDto(PasswordEntry source);
    public partial IQueryable<PasswordListDto> Project(IQueryable<PasswordEntry> query);
    [MapperIgnoreTarget(nameof(PasswordEntry.EncryptedPassword))]
    public partial PasswordEntry Create(CreatePasswordDto source);
    [MapperIgnoreTarget(nameof(PasswordEntry.EncryptedPassword))]
    [MapperIgnoreTarget(nameof(PasswordEntry.FolderId))]
    public partial void Update(UpdatePasswordDto source, PasswordEntry target);

    public partial IPEntryDto ToDto(IPEntry source);
    public partial IPEntry Create(CreateIPEntryDto source);
    public partial void Update(UpdateIPEntryDto source, IPEntry target);

    public partial SubnetDto ToDto(Subnet source);
    public partial IQueryable<SubnetDto> Project(IQueryable<Subnet> query);
    public partial Subnet Create(CreateSubnetDto source);
    public partial void Update(UpdateSubnetDto source, Subnet target);

    public partial LicenseDto ToDto(License source);
    public partial IQueryable<LicenseDto> Project(IQueryable<License> query);
    public partial License Create(CreateLicenseDto source);
    public partial void Update(UpdateLicenseDto source, License target);

    public partial ContactDto ToDto(Contact source);
    public partial IQueryable<ContactDto> Project(IQueryable<Contact> query);
    public partial Contact Create(CreateContactDto source);
    public partial void Update(UpdateContactDto source, Contact target);

    public ContractDto ToDto(Contract source) =>
        new(
            source.Id,
            source.Name,
            source.Vendor,
            source.Category,
            source.StartDate,
            source.EndDate,
            source.Value,
            source.Currency,
            source.AutoRenew,
            source.Notes,
            source.Starred,
            source.Status,
            source.DocumentName == null
                ? null
                : new ContractDocumentDto(
                    source.DocumentName,
                    source.DocumentMimeType ?? "",
                    source.DocumentSize ?? 0
                ),
            source.SortIndex, source.Service, source.Renewals, source.ServiceVersion);

    public partial Contract Create(CreateContractDto source);
    public partial void Update(UpdateContractDto source, Contract target);

    public partial PlanDto ToDto(Plan source);
    public partial IQueryable<PlanDto> Project(IQueryable<Plan> query);
    public Plan Create(CreatePlanDto source)
    {
        var plan = CreatePlan(source);
        plan.SubnetIds = source.SubnetIds?.ToList() ?? [];
        return plan;
    }

    [MapperIgnoreTarget(nameof(Plan.AssetIds))]
    [MapperIgnoreTarget(nameof(Plan.SubnetIds))]
    private partial Plan CreatePlan(CreatePlanDto source);
    [MapperIgnoreTarget(nameof(Plan.AssetIds))]
    [MapperIgnoreTarget(nameof(Plan.SubnetIds))]
    private partial void UpdatePlan(UpdatePlanDto source, Plan target);

    public void Update(UpdatePlanDto source, Plan target)
    {
        UpdatePlan(source, target);
        if (source.SubnetIds is not null)
            target.SubnetIds = source.SubnetIds.ToList();
    }

    public partial IncidentDto ToDto(Incident source);
    public partial IQueryable<IncidentDto> Project(IQueryable<Incident> query);
    [MapperIgnoreTarget(nameof(Incident.AssetIds))]
    [MapperIgnoreSource(nameof(CreateIncidentDto.AssetIds))]
    public partial Incident Create(CreateIncidentDto source);
    [MapperIgnoreTarget(nameof(Incident.AssetIds))]
    [MapperIgnoreSource(nameof(UpdateIncidentDto.AssetIds))]
    public partial void Update(UpdateIncidentDto source, Incident target);

    public partial KnowledgeArticleDto ToDto(KnowledgeArticle source);
    public partial IQueryable<KnowledgeArticleDto> Project(IQueryable<KnowledgeArticle> query);
    [MapperIgnoreTarget(nameof(KnowledgeArticle.AssetIds))]
    [MapperIgnoreSource(nameof(CreateKnowledgeArticleDto.AssetIds))]
    public partial KnowledgeArticle Create(CreateKnowledgeArticleDto source);
    [MapperIgnoreTarget(nameof(KnowledgeArticle.AssetIds))]
    [MapperIgnoreSource(nameof(UpdateKnowledgeArticleDto.AssetIds))]
    public partial void Update(UpdateKnowledgeArticleDto source, KnowledgeArticle target);

    public ProjectDto ToDto(Project source) =>
        new(source.Id, source.Name, source.Description, source.Color, source.CreatedAt, source.Tasks.Count, source.SortIndex);

    public IQueryable<ProjectDto> Project(IQueryable<Project> query) =>
        query.Select(source => new ProjectDto(source.Id, source.Name, source.Description, source.Color,
            source.CreatedAt, source.Tasks.Count, source.SortIndex));

    public partial Project Create(CreateProjectDto source);
    public partial void Update(UpdateProjectDto source, Project target);

    public partial WorkTaskDto ToDto(WorkTask source);
    public partial IQueryable<WorkTaskDto> Project(IQueryable<WorkTask> query);
    [MapperIgnoreTarget(nameof(WorkTask.AssetIds))]
    [MapperIgnoreTarget(nameof(WorkTask.PhotoIds))]
    [MapperIgnoreSource(nameof(CreateWorkTaskDto.AssetIds))]
    [MapperIgnoreSource(nameof(CreateWorkTaskDto.PhotoChanges))]
    public partial WorkTask Create(CreateWorkTaskDto source);
    [MapperIgnoreTarget(nameof(WorkTask.AssetIds))]
    [MapperIgnoreTarget(nameof(WorkTask.PhotoIds))]
    [MapperIgnoreSource(nameof(UpdateWorkTaskDto.AssetIds))]
    [MapperIgnoreSource(nameof(UpdateWorkTaskDto.PhotoChanges))]
    public partial void Update(UpdateWorkTaskDto source, WorkTask target);

    public partial GroupDto ToDto(Group source);
    public partial IQueryable<GroupDto> Project(IQueryable<Group> query);
    public partial Group Create(CreateGroupDto source);
    public partial void Update(UpdateGroupDto source, Group target);

    public WarrantyItemDto ToDto(WarrantyItem source) =>
        new(
            source.Id,
            source.Name,
            source.Vendor,
            source.SerialNumber,
            source.PurchaseDate,
            source.WarrantyEndDate,
            source.WarrantyType,
            source.ContactName,
            source.ContactPhone,
            source.ContactEmail,
            source.Notes,
            source.AssetId,
            source.Starred,
            source.Status,
            source.DocumentName == null
                ? null
                : new WarrantyDocumentDto(
                    source.DocumentName,
                    source.DocumentMimeType ?? "",
                    source.DocumentSize ?? 0
                ),
            source.SortIndex);

    public WarrantyItem Create(CreateWarrantyItemDto source)
    {
        var item = CreateWarranty(source);
        item.Id = Guid.Parse(source.Id);
        return item;
    }

    public void Update(UpdateWarrantyItemDto source, WarrantyItem target)
    {
        target.Id = Guid.Parse(source.Id);
        UpdateWarranty(source, target);
    }

    [MapperIgnoreTarget(nameof(WarrantyItem.Id))]
    private partial WarrantyItem CreateWarranty(CreateWarrantyItemDto source);

    [MapperIgnoreTarget(nameof(WarrantyItem.Id))]
    private partial void UpdateWarranty(UpdateWarrantyItemDto source, WarrantyItem target);

    public partial FileFolderDto ToDto(FileFolder source);
    public partial IQueryable<FileFolderDto> Project(IQueryable<FileFolder> query);

    public partial StoredFileDto ToDto(StoredFile source);
    public partial IQueryable<StoredFileDto> Project(IQueryable<StoredFile> query);
}
