using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AddAuditActivityAndStatistics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TargetAddress",
                table: "AuditShareEvents",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AuditActivityChains",
                columns: table => new
                {
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    LastSequence = table.Column<long>(type: "bigint", nullable: false),
                    LastHash = table.Column<byte[]>(type: "bytea", nullable: false),
                    RetainedSequence = table.Column<long>(type: "bigint", nullable: false),
                    RetainedHash = table.Column<byte[]>(type: "bytea", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditActivityChains", x => x.AuditId);
                });

            migrationBuilder.CreateTable(
                name: "AuditActivityEntries",
                columns: table => new
                {
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    Sequence = table.Column<long>(type: "bigint", nullable: false),
                    At = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: true),
                    ResourceId = table.Column<Guid>(type: "uuid", nullable: true),
                    PublicLinkId = table.Column<Guid>(type: "uuid", nullable: true),
                    Operation = table.Column<string>(type: "text", nullable: false),
                    Outcome = table.Column<string>(type: "text", nullable: false),
                    StatusCode = table.Column<int>(type: "integer", nullable: false),
                    PreviousHash = table.Column<byte[]>(type: "bytea", nullable: false),
                    Hash = table.Column<byte[]>(type: "bytea", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditActivityEntries", x => new { x.AuditId, x.Sequence });
                });

            migrationBuilder.CreateTable(
                name: "AuditShareDaily",
                columns: table => new
                {
                    LinkId = table.Column<Guid>(type: "uuid", nullable: false),
                    Day = table.Column<DateOnly>(type: "date", nullable: false),
                    Action = table.Column<string>(type: "text", nullable: false),
                    Outcome = table.Column<string>(type: "text", nullable: false),
                    Count = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareDaily", x => new { x.LinkId, x.Day, x.Action, x.Outcome });
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareEvents_LinkId_Action_Outcome_CreatedAt",
                table: "AuditShareEvents",
                columns: new[] { "LinkId", "Action", "Outcome", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditActivityEntries_AuditId_At",
                table: "AuditActivityEntries",
                columns: new[] { "AuditId", "At" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditActivityEntries_AuditId_Operation_Sequence",
                table: "AuditActivityEntries",
                columns: new[] { "AuditId", "Operation", "Sequence" });

            migrationBuilder.Sql("""
                CREATE FUNCTION hexorait_audit_activity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                    IF TG_OP = 'DELETE' AND current_setting('hexorait.audit_retention', TRUE) = 'enabled'
                        AND EXISTS (
                            SELECT 1 FROM "AuditActivityChains" c
                            WHERE c."AuditId" = OLD."AuditId" AND c."RetainedSequence" >= OLD."Sequence"
                        )
                    THEN
                        RETURN OLD;
                    END IF;
                    RAISE EXCEPTION 'Audit activity is append-only.';
                END;
                $$;
                CREATE TRIGGER audit_activity_append_only BEFORE UPDATE OR DELETE ON "AuditActivityEntries"
                FOR EACH ROW EXECUTE FUNCTION hexorait_audit_activity_append_only();
                CREATE TRIGGER audit_activity_no_truncate BEFORE TRUNCATE ON "AuditActivityEntries"
                FOR EACH STATEMENT EXECUTE FUNCTION hexorait_audit_activity_append_only();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TRIGGER audit_activity_append_only ON "AuditActivityEntries";
                DROP TRIGGER audit_activity_no_truncate ON "AuditActivityEntries";
                DROP FUNCTION hexorait_audit_activity_append_only();
                """);
            migrationBuilder.DropTable(
                name: "AuditActivityChains");

            migrationBuilder.DropTable(
                name: "AuditActivityEntries");

            migrationBuilder.DropTable(
                name: "AuditShareDaily");

            migrationBuilder.DropIndex(
                name: "IX_AuditShareEvents_LinkId_Action_Outcome_CreatedAt",
                table: "AuditShareEvents");

            migrationBuilder.DropColumn(
                name: "TargetAddress",
                table: "AuditShareEvents");
        }
    }
}
