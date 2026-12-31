namespace HexoraITApi.Domain.Entities;

public record ProcedureStep(string Instruction, string Responsible = "");

public sealed class KnowledgeRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ArticleId { get; set; }
    public int Version { get; set; }
    public string Kind { get; set; } = "";
    public string Actor { get; set; } = "";
    public DateTime At { get; set; } = DateTime.UtcNow;
    public string Reason { get; set; } = "";
    public string Snapshot { get; set; } = "";
    public string Confirmations { get; set; } = "[]";
    public int CompletedSteps { get; set; }
}
