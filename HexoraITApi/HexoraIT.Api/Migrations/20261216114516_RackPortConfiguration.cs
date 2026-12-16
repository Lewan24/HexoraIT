using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class RackPortConfiguration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_AssetCables_Assets_SourceId_OrganizationId",
                table: "AssetCables");

            migrationBuilder.DropForeignKey(
                name: "FK_AssetCables_Assets_TargetId_OrganizationId",
                table: "AssetCables");

            migrationBuilder.AddColumn<int>(
                name: "HardwareVersion",
                table: "Assets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "ManagedSwitch",
                table: "Assets",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "Panels",
                table: "Assets",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'");

            migrationBuilder.AddColumn<string>(
                name: "Ports",
                table: "Assets",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'");

            migrationBuilder.Sql("""
                UPDATE "Assets" SET "Ports" = (SELECT jsonb_agg(jsonb_build_object('Description', '', 'Connected', false))
                    FROM generate_series(1, 24)) WHERE "Type" = 16;
                """);

            migrationBuilder.AddForeignKey(
                name: "FK_AssetCables_Assets_SourceId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "SourceId", "OrganizationId" },
                principalTable: "Assets",
                principalColumns: new[] { "Id", "OrganizationId" },
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_AssetCables_Assets_TargetId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "TargetId", "OrganizationId" },
                principalTable: "Assets",
                principalColumns: new[] { "Id", "OrganizationId" },
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_AssetCables_Assets_SourceId_OrganizationId",
                table: "AssetCables");

            migrationBuilder.DropForeignKey(
                name: "FK_AssetCables_Assets_TargetId_OrganizationId",
                table: "AssetCables");

            migrationBuilder.DropColumn(
                name: "HardwareVersion",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "ManagedSwitch",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "Panels",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "Ports",
                table: "Assets");

            migrationBuilder.AddForeignKey(
                name: "FK_AssetCables_Assets_SourceId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "SourceId", "OrganizationId" },
                principalTable: "Assets",
                principalColumns: new[] { "Id", "OrganizationId" });

            migrationBuilder.AddForeignKey(
                name: "FK_AssetCables_Assets_TargetId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "TargetId", "OrganizationId" },
                principalTable: "Assets",
                principalColumns: new[] { "Id", "OrganizationId" });
        }
    }
}
