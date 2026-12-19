using Microsoft.EntityFrameworkCore;

namespace HexoraITApi.Domain.Entities;

[Index(nameof(OrganizationId), nameof(Resource), nameof(RecordId), nameof(CreatedAt))]
public class RecordComment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Organization Organization { get; set; } = null!;
    public string Resource { get; set; } = "";
    public Guid RecordId { get; set; }
    public Guid AuthorId { get; set; }
    public string Body { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<CommentReaction> Reactions { get; set; } = [];
}

[PrimaryKey(nameof(RecordCommentId), nameof(UserId))]
public class CommentReaction
{
    public Guid RecordCommentId { get; set; }
    public Guid UserId { get; set; }
}

[Index(nameof(RecipientId), nameof(OrganizationId), nameof(Read))]
[Index(nameof(MailPending), nameof(CreatedAt))]
public class MentionNotice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Organization Organization { get; set; } = null!;
    public string Resource { get; set; } = "";
    public Guid RecordId { get; set; }
    public Guid? CommentId { get; set; }
    public Guid ActorId { get; set; }
    public Guid RecipientId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool Read { get; set; }
    public bool MailPending { get; set; } = true;
}
