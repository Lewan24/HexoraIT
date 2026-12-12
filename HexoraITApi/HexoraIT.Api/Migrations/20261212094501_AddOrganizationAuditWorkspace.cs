using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AddOrganizationAuditWorkspace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AuditType",
                table: "OrganizationAudits",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "AuditedOrganization",
                table: "OrganizationAudits",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateOnly>(
                name: "CompletedOn",
                table: "OrganizationAudits",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CreatedAt",
                table: "OrganizationAudits",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "CreatedById",
                table: "OrganizationAudits",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Description",
                table: "OrganizationAudits",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Notes",
                table: "OrganizationAudits",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Number",
                table: "OrganizationAudits",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateOnly>(
                name: "PlannedCompletionOn",
                table: "OrganizationAudits",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResponsiblePerson",
                table: "OrganizationAudits",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<Guid>(
                name: "Revision",
                table: "OrganizationAudits",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddColumn<string>(
                name: "Scope",
                table: "OrganizationAudits",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateOnly>(
                name: "StartedOn",
                table: "OrganizationAudits",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "OrganizationAudits",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "planned");

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedAt",
                table: "OrganizationAudits",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.Sql("""
                WITH history AS (
                    SELECT "AuditId", min("CreatedAt") AS created,
                           max("CreatedAt") AS modified,
                           max("CreatedAt") FILTER (WHERE "Status" = 'completed') AS completed
                    FROM "OrganizationAuditUpdates"
                    GROUP BY "AuditId"
                ), latest AS (
                    SELECT DISTINCT ON ("AuditId") "AuditId", "Status"
                    FROM "OrganizationAuditUpdates"
                    ORDER BY "AuditId", "CreatedAt" DESC, "Id" DESC
                )
                UPDATE "OrganizationAudits" a
                SET "Status" = latest."Status",
                    "CreatedAt" = history.created,
                    "UpdatedAt" = history.modified,
                    "CompletedOn" = (history.completed AT TIME ZONE 'UTC')::date,
                    "Revision" = a."Id"
                FROM history JOIN latest USING ("AuditId")
                WHERE a."Id" = history."AuditId";
                """);

            migrationBuilder.CreateIndex(
                name: "IX_OrganizationAudits_OrganizationId_Status_AuditDate_Id",
                table: "OrganizationAudits",
                columns: new[] { "OrganizationId", "Status", "AuditDate", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_OrganizationAudits_OrganizationId_Status_AuditDate_Id",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "AuditType",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "AuditedOrganization",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "CompletedOn",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "CreatedById",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Description",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Notes",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Number",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "PlannedCompletionOn",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "ResponsiblePerson",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Scope",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "StartedOn",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "OrganizationAudits");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                table: "OrganizationAudits");
        }
    }
}
