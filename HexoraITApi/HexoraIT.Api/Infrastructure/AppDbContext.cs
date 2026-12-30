using System.Linq.Expressions;
using System.Reflection;
using System.Text.Json;
using HexoraITApi.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace HexoraITApi.Infrastructure;

public static class JsonValueConverters
{
    public static ValueConverter<List<string>, string> StringList { get; } = new(
        v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
        v => JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null) ?? new List<string>());

    public static ValueComparer<List<string>> StringListComparer { get; } = new(
        (a, b) => (a ?? new()).SequenceEqual(b ?? new()),
        v => v.Aggregate(0, (h, s) => HashCode.Combine(h, s.GetHashCode())),
        v => v.ToList());

    public static ValueConverter<List<Guid>, string> GuidList { get; } = new(
        v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
        v => JsonSerializer.Deserialize<List<Guid>>(v, (JsonSerializerOptions?)null) ?? new List<Guid>());

    public static ValueComparer<List<Guid>> GuidListComparer { get; } = new(
        (a, b) => (a ?? new()).SequenceEqual(b ?? new()),
        v => v.Aggregate(0, (h, g) => HashCode.Combine(h, g.GetHashCode())),
        v => v.ToList());
}

public static class PropertyBuilderExtensions
{
    public static void HasJsonRecords<T>(this Microsoft.EntityFrameworkCore.Metadata.Builders.PropertyBuilder<List<T>> builder)
        where T : class
    {
        builder.HasConversion(
            v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
            v => JsonSerializer.Deserialize<List<T>>(v, (JsonSerializerOptions?)null)!,
            new ValueComparer<List<T>>(
                (a, b) => (a ?? new()).SequenceEqual(b ?? new()),
                v => v.Aggregate(0, (h, item) => HashCode.Combine(h, item)), v => v.ToList()))
            .HasColumnType("jsonb");
    }

    public static void HasJsonStringList(this Microsoft.EntityFrameworkCore.Metadata.Builders.PropertyBuilder<List<string>> builder)
    {
        builder.HasConversion(JsonValueConverters.StringList, JsonValueConverters.StringListComparer)
               .HasColumnType("jsonb");
    }

    public static void HasJsonGuidList(this Microsoft.EntityFrameworkCore.Metadata.Builders.PropertyBuilder<List<Guid>> builder)
    {
        builder.HasConversion(JsonValueConverters.GuidList, JsonValueConverters.GuidListComparer)
               .HasColumnType("jsonb");
    }
}

public interface ICurrentOrgAccessor
{
    Guid? OrganizationId { get; }
}

public class AppDbContext(DbContextOptions<AppDbContext> options, ICurrentUserIdProvider currentUser) : DbContext(options)
{
    public DbSet<OperationTemplateVersion> OperationTemplates => Set<OperationTemplateVersion>();
    public DbSet<OperationResourceLink> OperationResourceLinks => Set<OperationResourceLink>();
    public DbSet<OperationRecord> OperationRecords => Set<OperationRecord>();
    public DbSet<OperationRevision> OperationRevisions => Set<OperationRevision>();
    public DbSet<OperationActivity> OperationActivities => Set<OperationActivity>();
    public DbSet<OperationTemplateSetting> OperationTemplateSettings => Set<OperationTemplateSetting>();
    public DbSet<OperationPolicy> OperationPolicies => Set<OperationPolicy>();
    public DbSet<OperationPolicyRevision> OperationPolicyRevisions => Set<OperationPolicyRevision>();

    private void ProtectOperationHistory()
    {
        if (ChangeTracker.Entries().Any(e => e.Entity is OperationTemplateVersion or OperationRevision or OperationActivity or OperationPolicyRevision &&
            e.State is EntityState.Modified or EntityState.Deleted))
            throw new InvalidOperationException("Published templates, revisions and operation history are append-only.");
        if (ChangeTracker.Entries<OperationRecord>().Any(e => e.State == EntityState.Deleted))
            throw new InvalidOperationException("Operation records may only be archived.");
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        var activity = CaptureOrganizationActivity();
        try { return base.SaveChanges(acceptAllChangesOnSuccess) - activity.Count; }
        catch { DetachActivity(activity); throw; }
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var activity = CaptureOrganizationActivity();
        var existing = ChangeTracker.Entries<MentionNotice>().Where(e => e.State == EntityState.Added).Select(e => e.Entity).ToHashSet();
        try
        {
            if (CurrentUserId is Guid actor) await Discussions.Capture(this, actor, cancellationToken);
            var captured = ChangeTracker.Entries<MentionNotice>().Count(e => e.State == EntityState.Added) - existing.Count;
            return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken) - activity.Count - captured;
        }
        catch
        {
            DetachActivity(activity);
            foreach (var entry in ChangeTracker.Entries<MentionNotice>().Where(e =>
                e.State == EntityState.Added && !existing.Contains(e.Entity)).ToList())
                entry.State = EntityState.Detached;
            throw;
        }
    }

    private List<OrganizationActivity> CaptureOrganizationActivity()
    {
        ProtectOperationHistory();
        foreach (var entry in ChangeTracker.Entries<WorkTask>().Where(e => e.State is EntityState.Added or EntityState.Modified))
        {
            var task = entry.Entity;
            if (task.Status != WorkTaskStatus.Todo || !string.IsNullOrWhiteSpace(task.Assignee))
                task.ClientEditLocked = true;
        }
        foreach (var entry in ChangeTracker.Entries<Incident>().Where(e => e.State is EntityState.Added or EntityState.Modified))
        {
            if (entry.Entity.CreatedByUserId.HasValue && entry.Entity.Status != IncidentStatus.Open)
                entry.Entity.ClientEditLocked = true;
        }
        if (CurrentUserId is not { } actor || actor == Guid.Empty) return [];
        var activity = OrganizationActivityCapture.Collect(ChangeTracker, actor);
        OrganizationActivities.AddRange(activity);
        return activity;
    }

    private void DetachActivity(List<OrganizationActivity> activity)
    {
        foreach (var item in activity) Entry(item).State = EntityState.Detached;
    }

    public DbSet<RecordComment> RecordComments => Set<RecordComment>();
    public DbSet<CommentReaction> CommentReactions => Set<CommentReaction>();
    public DbSet<MentionNotice> MentionNotices => Set<MentionNotice>();
    public DbSet<AuditEvent> AuditEvents => Set<AuditEvent>();
    public DbSet<IpRule> IpRules => Set<IpRule>();
    public DbSet<OrganizationActivity> OrganizationActivities => Set<OrganizationActivity>();
    private Guid? CurrentUserId => currentUser.UserId;
    public DbSet<ClientPermission> ClientPermissions => Set<ClientPermission>();
    public DbSet<PrivateNote> PrivateNotes => Set<PrivateNote>();
    public DbSet<DashboardLayout> DashboardLayouts => Set<DashboardLayout>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserOrganization> UserOrganizations => Set<UserOrganization>();
    public DbSet<GlobalEmailSettings> GlobalEmailSettings => Set<GlobalEmailSettings>();
    public DbSet<OrganizationNotificationSettings> OrganizationNotificationSettings => Set<OrganizationNotificationSettings>();
    public DbSet<AccountActionToken> AccountActionTokens => Set<AccountActionToken>();
    public DbSet<NotificationDelivery> NotificationDeliveries => Set<NotificationDelivery>();
    public DbSet<NotificationPolicy> NotificationPolicies => Set<NotificationPolicy>();
    public DbSet<AuditSettings> AuditSettings => Set<AuditSettings>();
    public DbSet<OrganizationRole> OrganizationRoles => Set<OrganizationRole>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<OrganizationAudit> OrganizationAudits => Set<OrganizationAudit>();
    public DbSet<AuditKey> AuditKeys => Set<AuditKey>();
    public DbSet<AuditMaterial> AuditMaterials => Set<AuditMaterial>();
    public DbSet<AuditMaterialVersion> AuditMaterialVersions => Set<AuditMaterialVersion>();
    public DbSet<AuditUnlockSession> AuditUnlockSessions => Set<AuditUnlockSession>();
    public DbSet<AuditRevokedLogin> AuditRevokedLogins => Set<AuditRevokedLogin>();
    public DbSet<AuditShareLink> AuditShareLinks => Set<AuditShareLink>();
    public DbSet<AuditShareEntry> AuditShareEntries => Set<AuditShareEntry>();
    public DbSet<AuditShareSession> AuditShareSessions => Set<AuditShareSession>();
    public DbSet<AuditShareRate> AuditShareRates => Set<AuditShareRate>();
    public DbSet<AuditShareBlock> AuditShareBlocks => Set<AuditShareBlock>();
    public DbSet<AuditShareEvent> AuditShareEvents => Set<AuditShareEvent>();
    public DbSet<AuditShareDaily> AuditShareDaily => Set<AuditShareDaily>();
    public DbSet<AuditActivityChain> AuditActivityChains => Set<AuditActivityChain>();
    public DbSet<AuditActivityEntry> AuditActivityEntries => Set<AuditActivityEntry>();
    public DbSet<OrganizationAuditUpdate> OrganizationAuditUpdates => Set<OrganizationAuditUpdate>();
    public DbSet<OrganizationAuditAttachment> OrganizationAuditAttachments => Set<OrganizationAuditAttachment>();
    public DbSet<Organization> Organizations => Set<Organization>();
    public DbSet<AssetCable> AssetCables => Set<AssetCable>();
    public DbSet<AssetRelation> AssetRelations => Set<AssetRelation>();
    public DbSet<Stocktake> Stocktakes => Set<Stocktake>();
    public DbSet<AssetLocation> AssetLocations => Set<AssetLocation>();
    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<PasswordEntry> Passwords => Set<PasswordEntry>();
    public DbSet<PasswordFolder> PasswordFolders => Set<PasswordFolder>();
    public DbSet<Subnet> Subnets => Set<Subnet>();
    public DbSet<IPEntry> IPEntries => Set<IPEntry>();
    public DbSet<License> Licenses => Set<License>();
    public DbSet<Contact> Contacts => Set<Contact>();
    public DbSet<Contract> Contracts => Set<Contract>();
    public DbSet<Plan> Plans => Set<Plan>();
    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<InventoryEntry> InventoryEntries => Set<InventoryEntry>();
    public DbSet<KnowledgeArticle> KnowledgeArticles => Set<KnowledgeArticle>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<AssetPhoto> AssetPhotos => Set<AssetPhoto>();
    public DbSet<IncidentPhoto> IncidentPhotos => Set<IncidentPhoto>();
    public DbSet<TaskPhoto> TaskPhotos => Set<TaskPhoto>();
    public DbSet<WorkTask> Tasks => Set<WorkTask>();
    public DbSet<Group> Groups => Set<Group>();
    public DbSet<WarrantyItem> WarrantyItems => Set<WarrantyItem>();
    public DbSet<DiagramNode> DiagramNodes => Set<DiagramNode>();
    public DbSet<DiagramEdge> DiagramEdges => Set<DiagramEdge>();
    
    public DbSet<FileFolder> FileFolders => Set<FileFolder>();
    public DbSet<StoredFile> StoredFiles => Set<StoredFile>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.Entity<AuditKey>(e =>
        {
            e.HasKey(a => a.AuditId);
            e.HasOne(a => a.Audit).WithOne().HasForeignKey<AuditKey>(a => a.AuditId);
            e.Property(a => a.Revision).IsConcurrencyToken();
        });
        b.Entity<AuditMaterial>(e =>
        {
            e.HasKey(a => new { a.AuditId, a.Id });
            e.HasOne<AuditKey>().WithMany().HasForeignKey(a => a.AuditId);
            e.HasOne<AuditMaterial>().WithMany().HasForeignKey(a => new { a.AuditId, a.ParentId }).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(a => new { a.AuditId, a.NameIndex }).IsUnique();
            e.HasIndex(a => new { a.AuditId, a.ParentId });
        });
        b.Entity<AuditMaterialVersion>(e =>
        {
            e.HasOne(a => a.Material).WithMany(a => a.Versions)
                .HasForeignKey(a => new { a.AuditId, a.MaterialId });
            e.HasIndex(a => new { a.AuditId, a.MaterialId, a.Number }).IsUnique();
        });
        b.Entity<AuditUnlockSession>(e =>
        {
            e.HasOne<AuditKey>().WithMany().HasForeignKey(a => a.AuditId);
            e.Property(a => a.TokenHash).IsConcurrencyToken();
            e.HasIndex(a => a.TokenHash).IsUnique();
            e.HasIndex(a => new { a.LoginId, a.AuditId });
            e.HasIndex(a => a.ExpiresAt);
        });
        b.Entity<AuditRevokedLogin>().HasIndex(a => a.ExpiresAt);
        b.Entity<AuditShareLink>(e =>
        {
            e.HasOne(a => a.Audit).WithMany().HasForeignKey(a => a.AuditId);
            e.HasIndex(a => a.Code).IsUnique();
            e.HasIndex(a => new { a.AuditId, a.CreatedAt });
            e.Property(a => a.Revision).IsConcurrencyToken();
        });
        b.Entity<AuditShareEntry>(e =>
        {
            e.HasOne<AuditShareLink>().WithMany(l => l.Entries).HasForeignKey(a => a.LinkId);
            e.HasOne(a => a.Version).WithMany().HasForeignKey(a => a.VersionId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(a => new { a.LinkId, a.ParentId });
        });
        b.Entity<AuditShareSession>(e =>
        {
            e.HasOne(a => a.Link).WithMany().HasForeignKey(a => a.LinkId);
            e.HasIndex(a => a.TokenHash).IsUnique();
            e.HasIndex(a => a.ExpiresAt);
        });
        b.Entity<AuditShareRate>(e =>
        {
            e.HasKey(a => a.Key);
            e.HasIndex(a => a.ExpiresAt);
        });
        b.Entity<AuditShareBlock>(e => e.HasKey(a => new { a.LinkId, a.Address }));
        b.Entity<AuditShareEvent>(e =>
        {
            e.HasIndex(a => new { a.LinkId, a.CreatedAt, a.Id });
            e.HasIndex(a => new { a.LinkId, a.Action, a.Outcome, a.CreatedAt });
            e.HasIndex(a => a.CreatedAt);
        });
        b.Entity<AuditShareDaily>(e => e.HasKey(a => new { a.LinkId, a.Day, a.Action, a.Outcome }));
        b.Entity<AuditActivityChain>(e => e.HasKey(a => a.AuditId));
        b.Entity<AuditActivityEntry>(e =>
        {
            e.HasKey(a => new { a.AuditId, a.Sequence });
            e.HasIndex(a => new { a.AuditId, a.At });
            e.HasIndex(a => new { a.AuditId, a.Operation, a.Sequence });
        });
        b.Entity<OrganizationAudit>(e =>
        {
            e.HasOne<Organization>().WithMany().HasForeignKey(a => a.OrganizationId);
            e.Property(a => a.Title).HasMaxLength(160);
            e.Property(a => a.Status).HasMaxLength(20).HasDefaultValue("planned");
            e.Property(a => a.Number).HasMaxLength(100);
            e.Property(a => a.AuditedOrganization).HasMaxLength(200);
            e.Property(a => a.AuditType).HasMaxLength(100);
            e.Property(a => a.Scope).HasMaxLength(4000);
            e.Property(a => a.Description).HasMaxLength(4000);
            e.Property(a => a.ResponsiblePerson).HasMaxLength(200);
            e.Property(a => a.Notes).HasMaxLength(4000);
            e.Property(a => a.Revision).IsConcurrencyToken();
            e.HasIndex(a => new { a.OrganizationId, a.AuditDate, a.Id });
            e.HasIndex(a => new { a.OrganizationId, a.Status, a.AuditDate, a.Id });
        });
        b.Entity<OrganizationAuditUpdate>(e =>
        {
            e.HasOne(u => u.Audit).WithMany(a => a.Updates).HasForeignKey(u => u.AuditId);
            e.Property(u => u.Status).HasMaxLength(20);
            e.Property(u => u.Note).HasMaxLength(4000);
            e.HasIndex(u => new { u.AuditId, u.CreatedAt, u.Id });
        });
        b.Entity<OrganizationAuditAttachment>(e =>
        {
            e.HasOne(f => f.Update).WithMany(u => u.Attachments).HasForeignKey(f => f.UpdateId);
            e.Property(f => f.FileName).HasMaxLength(240);
        });
        b.Entity<OperationTemplateVersion>(e =>
        {
            e.Property(t => t.Key).HasMaxLength(40);
            e.HasOne<Organization>().WithMany().HasForeignKey(t => t.OrganizationId).OnDelete(DeleteBehavior.Restrict);
            e.Property(t => t.ContentHash).HasMaxLength(64);
            e.Property(t => t.SchemaJson).HasColumnType("jsonb");
            e.HasIndex(t => new { t.Key, t.Version }).IsUnique();
            e.HasIndex(t => new { t.Key, t.ContentHash }).IsUnique();
        });
        b.Entity<OperationTemplateSetting>(e =>
        {
            e.HasKey(t => new { t.OrganizationId, t.TemplateKey });
            e.Property(t => t.TemplateKey).HasMaxLength(40);
            e.Property(t => t.RevisionToken).IsConcurrencyToken();
            e.HasOne<Organization>().WithMany().HasForeignKey(t => t.OrganizationId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OperationPolicy>(e =>
        {
            e.HasKey(p => p.OrganizationId);
            e.Property(p => p.RevisionToken).IsConcurrencyToken();
            e.Property(p => p.ReportingRulesJson).HasColumnType("jsonb");
            e.HasOne<Organization>().WithMany().HasForeignKey(p => p.OrganizationId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OperationPolicyRevision>(e =>
        {
            e.Property(p => p.SnapshotJson).HasColumnType("jsonb");
            e.HasIndex(p => new { p.OrganizationId, p.CreatedAt });
            e.HasOne<Organization>().WithMany().HasForeignKey(p => p.OrganizationId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OperationRecord>(e =>
        {
            e.HasAlternateKey(r => new { r.Id, r.OrganizationId });
            e.Property(r => r.Title).HasMaxLength(200);
            e.Property(r => r.Description).HasMaxLength(10000);
            e.Property(r => r.Number).HasMaxLength(40);
            e.Property(r => r.Status).HasMaxLength(40);
            e.Property(r => r.ChangeType).HasMaxLength(20);
            e.Property(r => r.Priority).HasMaxLength(20);
            e.Property(r => r.Risk).HasMaxLength(20);
            e.Property(r => r.Category).HasMaxLength(10);
            e.Property(r => r.ValuesJson).HasColumnType("jsonb");
            e.Property(r => r.RevisionToken).IsConcurrencyToken();
            e.HasIndex(r => new { r.OrganizationId, r.Year, r.Sequence }).IsUnique();
            e.HasIndex(r => new { r.OrganizationId, r.Number }).IsUnique();
            e.HasIndex(r => new { r.OrganizationId, r.Status, r.ModifiedAt });
            e.HasIndex(r => new { r.OrganizationId, r.AssetId });
            e.HasIndex(r => new { r.OrganizationId, r.RequesterId });
            e.HasOne<OperationTemplateVersion>().WithMany().HasForeignKey(r => r.TemplateVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<UserOrganization>().WithMany().HasForeignKey(r => new { r.RequesterId, r.OrganizationId }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<UserOrganization>().WithMany().HasForeignKey(r => new { r.ImplementerId, r.OrganizationId }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<UserOrganization>().WithMany().HasForeignKey(r => new { r.OwnerId, r.OrganizationId }).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OperationResourceLink>(e =>
        {
            e.HasKey(link => new { link.RecordId, link.Resource, link.ResourceId });
            e.Property(link => link.Resource).HasMaxLength(32);
            e.HasIndex(link => new { link.OrganizationId, link.Resource, link.ResourceId });
            e.HasOne<OperationRecord>().WithMany(record => record.ResourceLinks)
                .HasForeignKey(link => new { link.RecordId, link.OrganizationId }).HasPrincipalKey(record => new { record.Id, record.OrganizationId });
        });
        b.Entity<OperationRevision>(e =>
        {
            e.Property(r => r.SnapshotJson).HasColumnType("jsonb");
            e.HasOne<OperationRecord>().WithMany().HasForeignKey(r => new { r.RecordId, r.OrganizationId }).HasPrincipalKey(r => new { r.Id, r.OrganizationId }).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(r => new { r.RecordId, r.RevisionToken }).IsUnique();
        });
        b.Entity<OperationActivity>(e =>
        {
            e.Property(a => a.EventType).HasMaxLength(60);
            e.Property(a => a.FromStatus).HasMaxLength(40);
            e.Property(a => a.ToStatus).HasMaxLength(40);
            e.HasOne<OperationRecord>().WithMany().HasForeignKey(a => new { a.RecordId, a.OrganizationId }).HasPrincipalKey(r => new { r.Id, r.OrganizationId }).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(a => new { a.OrganizationId, a.RecordId, a.OccurredAt });
        });
        b.Entity<Organization>().Property(o => o.ActivityRetentionDays).HasDefaultValue(OrganizationActivityRetention.DefaultDays);
        b.Entity<OrganizationActivity>(e =>
        {
            e.Property(a => a.Action).HasMaxLength(32);
            e.Property(a => a.Resource).HasMaxLength(64);
            e.Property(a => a.ResourceName).HasMaxLength(260);
            e.Property(a => a.ChangedFields).HasMaxLength(256);
            e.HasIndex(a => new { a.OrganizationId, a.ResourceId, a.OccurredAt });
            e.Property(a => a.PreviousName).HasMaxLength(260);
            e.HasOne<Organization>().WithMany().HasForeignKey(a => a.OrganizationId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(a => new { a.OrganizationId, a.OccurredAt, a.Id });
        });
        b.Entity<AuditEvent>(e =>
        {
            e.HasKey(a => a.Id);
            e.Property(a => a.EventType).HasMaxLength(80);
            e.Property(a => a.Severity).HasMaxLength(16);
            e.Property(a => a.Source).HasMaxLength(16);
            e.Property(a => a.Account).HasMaxLength(256);
            e.Property(a => a.SessionId).HasMaxLength(80);
            e.Property(a => a.ClientIp).HasMaxLength(45);
            e.Property(a => a.PeerIp).HasMaxLength(45);
            e.Property(a => a.Method).HasMaxLength(16);
            e.Property(a => a.Path).HasMaxLength(2048);
            e.Property(a => a.Route).HasMaxLength(512);
            e.Property(a => a.TraceId).HasMaxLength(128);
            e.Property(a => a.UserAgent).HasMaxLength(512);
            e.Property(a => a.RedirectPath).HasMaxLength(2048);
            e.Property(a => a.Signal).HasMaxLength(128);
            e.HasIndex(a => new { a.OccurredAt, a.Id });
            e.HasIndex(a => new { a.ClientIp, a.OccurredAt });
            e.HasIndex(a => new { a.UserId, a.OccurredAt });
            e.HasIndex(a => new { a.TargetUserId, a.OccurredAt });
            e.HasIndex(a => new { a.Account, a.OccurredAt });
            e.HasIndex(a => a.TraceId);
            e.HasIndex(a => a.SessionId);
        });
        b.Entity<ClientPermission>(e =>
        {
            e.Property(p => p.Resource).HasMaxLength(40);
            e.HasIndex(p => new { p.UserId, p.OrganizationId, p.Resource, p.ResourceId }).IsUnique();
            e.HasOne<UserOrganization>().WithMany().HasForeignKey(p => new { p.UserId, p.OrganizationId });
        });

        b.Entity<PrivateNote>(e =>
        {
            e.Property(n => n.Title).HasMaxLength(200).IsRequired();
            e.Property(n => n.Content).HasMaxLength(100000).IsRequired();
            e.HasIndex(n => new { n.UserId, n.OrganizationId });
            e.HasOne<User>().WithMany().HasForeignKey(n => n.UserId);
            e.HasOne<Organization>().WithMany().HasForeignKey(n => n.OrganizationId);
            e.HasQueryFilter(n => n.UserId == CurrentUserId &&
                UserOrganizations.Any(m => m.UserId == CurrentUserId && m.OrganizationId == n.OrganizationId) &&
                Organizations.Any(o => o.Id == n.OrganizationId));
        });

        b.Entity<OrganizationRole>(e =>
        {
            e.HasAlternateKey(r => new { r.Id, r.OrganizationId });
            e.Property(r => r.Name).HasMaxLength(100).IsRequired();
            e.HasIndex(r => new { r.OrganizationId, r.Name }).IsUnique();
            e.HasOne(r => r.Organization).WithMany().HasForeignKey(r => r.OrganizationId);
        });
        b.Entity<RolePermission>(e =>
        {
            e.Property(p => p.Resource).HasMaxLength(40).IsRequired();
            e.HasIndex(p => new { p.RoleId, p.Resource, p.ResourceId }).IsUnique();
            e.HasOne(p => p.Role).WithMany(r => r.Permissions).HasForeignKey(p => p.RoleId);
        });

        b.Entity<DashboardLayout>(e =>
        {
            e.HasIndex(d => new { d.UserId, d.OrganizationId }).IsUnique();
            e.Property(d => d.SectionOrder).HasJsonStringList();
            e.Property(d => d.HiddenSections).HasJsonStringList();
        });
        
        b.Entity<Organization>(e =>
        {
            e.Property(o => o.HiddenModules).HasJsonStringList();
            e.Property(o => o.Name).HasMaxLength(200).IsRequired();
            e.Property(o => o.Color).HasMaxLength(20);
            e.Property(o => o.Initials).HasMaxLength(8);
        });

        b.Entity<Stocktake>(e =>
        {
            e.Property(x => x.Rows).HasJsonRecords();
            e.Property(x => x.Version).IsConcurrencyToken();
            e.HasOne<UserOrganization>().WithMany().HasForeignKey(x => new { x.UserId, x.OrganizationId })
                .OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => new { x.UserId, x.OrganizationId }).IsUnique().HasFilter("\"ClosedAt\" IS NULL");
            e.HasQueryFilter(x => x.UserId == CurrentUserId && Organizations.Any(o => o.Id == x.OrganizationId));
        });

        b.Entity<AssetLocation>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(96).IsRequired();
            e.HasIndex(x => new { x.OrganizationId, x.ParentId, x.Name }).IsUnique().AreNullsDistinct(false);
            e.HasOne<AssetLocation>().WithMany().HasForeignKey(x => new { x.ParentId, x.OrganizationId })
                .HasPrincipalKey(x => new { x.Id, x.OrganizationId }).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<AssetPhoto>(e =>
        {
            e.HasKey(p => new { p.AssetId, p.Id });
            e.HasOne<Asset>().WithMany().HasForeignKey(p => p.AssetId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Asset>(e =>
        {
            e.Property(a => a.PhotoIds).HasJsonGuidList();
            e.Property(a => a.PhotoIds).HasDefaultValueSql("'[]'");
            e.Property(a => a.Specifications).HasJsonRecords();
            e.Property(a => a.Ports).HasJsonRecords();
            e.Property(a => a.Ports).HasDefaultValueSql("'[]'");
            e.Property(a => a.Panels).HasJsonRecords();
            e.Property(a => a.Panels).HasDefaultValueSql("'[]'");
            e.Property(a => a.Specifications).HasDefaultValueSql("'[]'");
            e.Property(a => a.LocationId).IsConcurrencyToken();
            e.HasOne<AssetLocation>().WithMany().HasForeignKey(a => new { a.LocationId, a.OrganizationId })
                .HasPrincipalKey(x => new { x.Id, x.OrganizationId }).OnDelete(DeleteBehavior.NoAction);
            e.Property(a => a.TechnicalOwner).HasMaxLength(200);
            e.Property(a => a.Name).HasMaxLength(200).IsRequired();
            e.Property(a => a.Tags).HasJsonStringList();
            e.HasIndex(a => new { a.OrganizationId, a.Name });
        });

        b.Entity<AssetCable>(e =>
        {
            e.Property(c => c.Label).HasMaxLength(80);
            e.Property(c => c.SourcePort).HasMaxLength(80);
            e.Property(c => c.TargetPort).HasMaxLength(80);
            e.Property(c => c.Medium).HasMaxLength(8);
            e.HasIndex(c => new { c.OrganizationId, c.Label }).IsUnique();
            e.HasOne<Asset>().WithMany().HasForeignKey(c => new { c.SourceId, c.OrganizationId })
                .HasPrincipalKey(a => new { a.Id, a.OrganizationId }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Asset>().WithMany().HasForeignKey(c => new { c.TargetId, c.OrganizationId })
                .HasPrincipalKey(a => new { a.Id, a.OrganizationId }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<StoredFile>().WithMany().HasForeignKey(c => c.ProjectId).OnDelete(DeleteBehavior.SetNull);
            e.HasQueryFilter(c => Assets.Any(a => a.Id == c.SourceId) && Assets.Any(a => a.Id == c.TargetId));
        });
        b.Entity<AssetRelation>(e =>
        {
            e.Property(r => r.Kind).HasMaxLength(32);
            e.Property(r => r.PatchCords).HasJsonRecords();
            e.Property(r => r.PatchCords).HasDefaultValueSql("'[]'").IsConcurrencyToken();
            e.Property(r => r.Face).HasMaxLength(5);
            e.HasIndex(r => r.TargetId).IsUnique().HasFilter("\"Kind\" = 'rackMount'");
            e.HasIndex(r => new { r.SourceId, r.TargetId, r.Kind }).IsUnique();
            e.HasOne<Asset>().WithMany().HasForeignKey(r => new { r.SourceId, r.OrganizationId })
                .HasPrincipalKey(a => new { a.Id, a.OrganizationId }).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Asset>().WithMany().HasForeignKey(r => new { r.TargetId, r.OrganizationId })
                .HasPrincipalKey(a => new { a.Id, a.OrganizationId }).OnDelete(DeleteBehavior.NoAction);
            e.ToTable(t => t.HasCheckConstraint("CK_AssetRelations_Distinct", "\"SourceId\" <> \"TargetId\""));
            e.HasQueryFilter(r => Assets.Any(a => a.Id == r.SourceId && a.OrganizationId == r.OrganizationId)
                && Assets.Any(a => a.Id == r.TargetId && a.OrganizationId == r.OrganizationId));
        });

        b.Entity<PasswordEntry>(e =>
        {
            e.Property(p => p.Name).HasMaxLength(200).IsRequired();
            e.Property(p => p.Tags).HasJsonStringList();
            e.HasOne<PasswordFolder>().WithMany().HasForeignKey(p => p.FolderId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(p => p.DeletedAt).HasFilter("\"DeletedAt\" IS NOT NULL");
            e.HasQueryFilter("ActivePasswords", p => p.DeletedAt == null);
        });

        b.Entity<PasswordFolder>(e =>
        {
            e.Property(p => p.Name).HasMaxLength(200).IsRequired();
            e.HasIndex(p => new { p.OrganizationId, p.ParentId });
            e.HasOne<Organization>().WithMany().HasForeignKey(p => p.OrganizationId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<PasswordFolder>().WithMany().HasForeignKey(p => p.ParentId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<Subnet>(e =>
        {
            e.Property(s => s.Name).HasMaxLength(200).IsRequired();
            e.HasMany(s => s.Ips)
             .WithOne(ip => ip.Subnet)
             .HasForeignKey(ip => ip.SubnetId)
             .OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<IPEntry>(e =>
        {
            e.Property(ip => ip.Ip).HasMaxLength(45).IsRequired();
        });

        b.Entity<License>(e =>
        {
            e.Property(l => l.Name).HasMaxLength(200).IsRequired();
            e.Property(l => l.Cost).HasColumnType("decimal(18,2)");
        });

        b.Entity<Contact>(e =>
        {
            e.Property(c => c.Tags).HasJsonStringList();
        });

        b.Entity<Contract>(e =>
        {
            e.Property(x => x.Service).HasColumnType("jsonb").HasConversion(
                v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                v => JsonSerializer.Deserialize<ExternalService>(v, (JsonSerializerOptions?)null));
            e.Property(x => x.Renewals).HasJsonRecords();
            e.Property(x => x.Renewals).HasDefaultValueSql("'[]'");
            e.Property(x => x.ServiceVersion).IsConcurrencyToken();
            e.Property(c => c.Value).HasColumnType("decimal(18,2)");
        });

        b.Entity<Plan>(e =>
        {
            e.Property(p => p.Tags).HasJsonStringList();
            e.Property(p => p.AssetIds).HasJsonGuidList();
            e.Property(p => p.SubnetIds).HasJsonGuidList();
            e.Property(p => p.EstimatedCost)
                .HasColumnType("decimal(18,2)");
        });

        b.Entity<IncidentPhoto>(e =>
        {
            e.HasKey(p => new { p.IncidentId, p.Id });
            e.HasOne<Incident>().WithMany().HasForeignKey(p => p.IncidentId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Incident>(e =>
        {
            e.Property(i => i.PhotoIds).HasJsonGuidList();
            e.Property(i => i.ClientEditLocked).IsConcurrencyToken();
            e.HasIndex(i => new { i.OrganizationId, i.CreatedByUserId, i.CreatedAt });
            e.Property(i => i.Tags).HasJsonStringList();
            e.Property(i => i.AffectedSystems).HasJsonStringList();
            e.Property(i => i.AssetIds).HasJsonGuidList();
        });

        b.Entity<InventoryEntry>(e =>
        {
            e.Property(x => x.Number).HasMaxLength(100);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.UnitValue).HasPrecision(12, 2);
            e.HasIndex(x => new { x.OrganizationId, x.NumberKey }).IsUnique();
            e.Property(x => x.Version).IsConcurrencyToken();
            e.Property(x => x.AssetIds).HasJsonGuidList();
            e.Property(x => x.Fields).HasJsonRecords();
            e.Property(x => x.Revisions).HasJsonRecords();
        });

        b.Entity<KnowledgeRecord>(e =>
        {
            e.HasOne<KnowledgeArticle>().WithMany().HasForeignKey(r => r.ArticleId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(r => new { r.ArticleId, r.At });
            e.Property(r => r.CompletedSteps).IsConcurrencyToken();
            e.HasQueryFilter(r => KnowledgeArticles.Any(a => a.Id == r.ArticleId));
        });

        b.Entity<KnowledgeArticle>(e =>
        {
            e.Property(a => a.ChangeToken).IsConcurrencyToken();
            e.Property(a => a.Steps).HasJsonRecords();
            // Publication is checked wherever articles are queried, including exports and links.
            e.HasQueryFilter("Publication", a => a.State == "published" || UserOrganizations.Any(m =>
                m.OrganizationId == a.OrganizationId && m.UserId == CurrentUserId && (
                m.User.SystemRole == SystemRole.Client
                    ? ClientPermissions.Any(p => p.OrganizationId == a.OrganizationId && p.UserId == m.UserId &&
                        p.Resource == "knowledge" && p.CanWrite && (p.ResourceId == a.Id ||
                        (p.ResourceId == Guid.Empty && !ClientPermissions.Any(x => x.OrganizationId == a.OrganizationId &&
                            x.UserId == m.UserId && x.Resource == "knowledge" && x.ResourceId == a.Id))))
                    : m.CustomRoleId == null ? m.Role >= OrgRole.Member :
                        RolePermissions.Any(p => p.RoleId == m.CustomRoleId && p.Resource == "knowledge" && p.CanWrite &&
                            (p.ResourceId == a.Id || (p.ResourceId == Guid.Empty && !RolePermissions.Any(x =>
                                x.RoleId == m.CustomRoleId && x.Resource == "knowledge" && x.ResourceId == a.Id)))))));

            e.Property(a => a.AssetIds).HasJsonGuidList();
            e.Property(a => a.Tags).HasJsonStringList();
        });

        b.Entity<Project>(e =>
        {
            e.Property(p => p.Name).HasMaxLength(200).IsRequired();
        });
        
        b.Entity<TaskPhoto>(e =>
        {
            e.HasKey(p => new { p.TaskId, p.Id });
            e.HasOne<WorkTask>().WithMany().HasForeignKey(p => p.TaskId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<WorkTask>(e =>
        {
            e.Property(t => t.PhotoIds).HasJsonGuidList();
            e.Property(t => t.ClientEditLocked).IsConcurrencyToken();
            e.Property(t => t.Tags).HasJsonStringList();
            e.Property(t => t.AssetIds).HasJsonGuidList();
            e.HasOne(t => t.Project)
                .WithMany(p => p.Tasks)
                .HasForeignKey(t => t.ProjectId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<Group>(e =>
        {
            e.Property(g => g.Tags).HasJsonStringList();
            e.Property(g => g.Members).HasJsonStringList();
            e.Property(g => g.LinkedAssets).HasJsonGuidList();
        });

        b.Entity<WarrantyItem>(e =>
        {
            e.Property(w => w.Name).HasMaxLength(200).IsRequired();
        });

        b.Entity<DiagramNode>(e =>
        {
            e.Property(n => n.Label).HasMaxLength(200);
        });
        b.Entity<DiagramEdge>(e =>
        {
            e.HasOne<DiagramNode>()
             .WithMany()
             .HasForeignKey(edge => edge.SourceNodeId)
             .OnDelete(DeleteBehavior.Cascade);
            e.HasOne<DiagramNode>()
             .WithMany()
             .HasForeignKey(edge => edge.TargetNodeId)
             .OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<User>(e =>
        {
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).HasMaxLength(256).IsRequired();
            e.Property(u => u.DisplayName).HasMaxLength(200);
        });

        b.Entity<GlobalEmailSettings>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Host).HasMaxLength(255);
            e.Property(x => x.Username).HasMaxLength(255);
            e.Property(x => x.FromAddress).HasMaxLength(256);
            e.Property(x => x.FromName).HasMaxLength(200);
        });
        b.Entity<NotificationPolicy>().Property(p => p.ClientReminderDays).HasDefaultValue(2);
        b.Entity<OrganizationNotificationSettings>(e =>
        {
            e.HasKey(x => x.OrganizationId);
            e.HasOne(x => x.Organization).WithOne().HasForeignKey<OrganizationNotificationSettings>(x => x.OrganizationId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<AccountActionToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => new { x.UserId, x.Purpose, x.ExpiresAt });
            e.Property(x => x.Purpose).HasMaxLength(40);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<NotificationDelivery>(e =>
        {
            e.HasIndex(x => new { x.OrganizationId, x.EventType, x.ResourceId, x.EffectiveDate }).IsUnique();
            e.Property(x => x.EventType).HasMaxLength(40);
        });

        b.Entity<UserOrganization>(e =>
        {
            e.HasKey(uo => new { uo.UserId, uo.OrganizationId });
            e.HasOne(uo => uo.User).WithMany(u => u.Memberships).HasForeignKey(uo => uo.UserId);
            e.HasOne(uo => uo.Organization).WithMany(o => o.Memberships).HasForeignKey(uo => uo.OrganizationId);
            e.HasOne(uo => uo.CustomRole).WithMany()
                .HasForeignKey(uo => new { uo.CustomRoleId, uo.OrganizationId })
                .HasPrincipalKey(r => new { r.Id, r.OrganizationId })
                .OnDelete(DeleteBehavior.Restrict);
        });
        
        b.Entity<FileFolder>(e =>
        {
            e.Property(f => f.Name).HasMaxLength(200).IsRequired();
            e.HasOne<FileFolder>()
                .WithMany()
                .HasForeignKey(f => f.ParentFolderId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Subnet>().Property(s => s.DhcpStart).HasMaxLength(45);
        b.Entity<Subnet>().Property(s => s.DhcpEnd).HasMaxLength(45);
        b.Entity<Subnet>().Property(s => s.SyncRevision).IsConcurrencyToken();
        b.Entity<IPEntry>().Property(ip => ip.IsAutoManaged).IsConcurrencyToken();
        b.Entity<IPEntry>().HasIndex(ip => ip.AssetId).IsUnique()
            .HasFilter("\"IsAutoManaged\" = TRUE AND \"AssetId\" IS NOT NULL");

        b.Entity<StoredFile>(e =>
        {
            e.Property(f => f.AssetIds).HasJsonGuidList();
            e.Property(f => f.BlobPath).IsConcurrencyToken();
            e.Property(f => f.Name).HasMaxLength(260).IsRequired();
            e.HasOne<FileFolder>()
                .WithMany()
                .HasForeignKey(f => f.FolderId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        
        b.Entity<Organization>().HasQueryFilter(o => !o.IsDeleted);
        
        ApplyOrganizationQueryFilters(b);
        ApplyUtcDateTimeConversion(b);
    }
    
    private void ApplyUtcDateTimeConversion(ModelBuilder b)
    {
        var utcConverter = new ValueConverter<DateTime, DateTime>(
            v => v.Kind == DateTimeKind.Utc ? v : DateTime.SpecifyKind(v, DateTimeKind.Utc),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        var utcNullableConverter = new ValueConverter<DateTime?, DateTime?>(
            v => v.HasValue
                ? (v.Value.Kind == DateTimeKind.Utc ? v.Value : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc))
                : v,
            v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);

        foreach (var entityType in b.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTime))
                    property.SetValueConverter(utcConverter);
                else if (property.ClrType == typeof(DateTime?))
                    property.SetValueConverter(utcNullableConverter);
            }
        }
    }

    private void ApplyOrganizationQueryFilters(ModelBuilder b)
    {
        var buildFilter = typeof(AppDbContext)
            .GetMethod(nameof(BuildOrgFilter), BindingFlags.NonPublic | BindingFlags.Instance)!;

        foreach (var entityType in b.Model.GetEntityTypes())
        {
            if (!typeof(BaseEntity).IsAssignableFrom(entityType.ClrType)) continue;

            var filter = buildFilter.MakeGenericMethod(entityType.ClrType).Invoke(this, null);
            b.Entity(entityType.ClrType).HasQueryFilter("OrganizationAccess", (LambdaExpression)filter!);

            if (Database.IsNpgsql())
            {
                b.Entity(entityType.ClrType)
                    .Property<uint>("xmin")
                    .HasColumnName("xmin")
                    .HasColumnType("xid")
                    .ValueGeneratedOnAddOrUpdate()
                    .IsConcurrencyToken();
            }
        }
    }
    
    private LambdaExpression BuildOrgFilter<TEntity>() where TEntity : BaseEntity
    {
        var resource = OrganizationResources.ForEntity(typeof(TEntity));
        Expression<Func<TEntity, bool>> filter = e =>
            CurrentUserId != null &&
            Set<UserOrganization>()
                .Any(uo =>
                    uo.UserId == CurrentUserId &&
                    uo.OrganizationId == e.OrganizationId &&
                    (uo.User.SystemRole == SystemRole.Client
                     ? (Set<ClientPermission>().Any(p => p.UserId == uo.UserId && p.OrganizationId == e.OrganizationId && p.Resource == resource && p.ResourceId == e.Id && p.CanRead) ||
                        (Set<ClientPermission>().Any(p => p.UserId == uo.UserId && p.OrganizationId == e.OrganizationId && p.Resource == resource && p.ResourceId == Guid.Empty && p.CanRead) &&
                         !Set<ClientPermission>().Any(p => p.UserId == uo.UserId && p.OrganizationId == e.OrganizationId && p.Resource == resource && p.ResourceId == e.Id)))
                     : (uo.CustomRoleId == null ||
                     (Set<RolePermission>().Any(p => p.RoleId == uo.CustomRoleId &&
                         p.Resource == resource && p.ResourceId == e.Id && p.CanRead) ||
                      (Set<RolePermission>().Any(p => p.RoleId == uo.CustomRoleId &&
                         p.Resource == resource && p.ResourceId == Guid.Empty && p.CanRead) &&
                      !Set<RolePermission>().Any(p => p.RoleId == uo.CustomRoleId &&
                         p.Resource == resource && p.ResourceId == e.Id)))))) &&
            Set<Organization>()
                .Any(o => o.Id == e.OrganizationId);

        return filter;
    }
}
