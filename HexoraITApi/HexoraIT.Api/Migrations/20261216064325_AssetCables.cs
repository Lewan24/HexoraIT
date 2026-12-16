using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AssetCables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AssetCables",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    SourceId = table.Column<Guid>(type: "uuid", nullable: false),
                    TargetId = table.Column<Guid>(type: "uuid", nullable: false),
                    Label = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SourcePort = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    TargetPort = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Medium = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    Vlan = table.Column<int>(type: "integer", nullable: true),
                    ProjectId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AssetCables", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AssetCables_Assets_SourceId_OrganizationId",
                        columns: x => new { x.SourceId, x.OrganizationId },
                        principalTable: "Assets",
                        principalColumns: new[] { "Id", "OrganizationId" });
                    table.ForeignKey(
                        name: "FK_AssetCables_Assets_TargetId_OrganizationId",
                        columns: x => new { x.TargetId, x.OrganizationId },
                        principalTable: "Assets",
                        principalColumns: new[] { "Id", "OrganizationId" });
                    table.ForeignKey(
                        name: "FK_AssetCables_StoredFiles_ProjectId",
                        column: x => x.ProjectId,
                        principalTable: "StoredFiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AssetCables_OrganizationId_Label",
                table: "AssetCables",
                columns: new[] { "OrganizationId", "Label" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AssetCables_ProjectId",
                table: "AssetCables",
                column: "ProjectId");

            migrationBuilder.CreateIndex(
                name: "IX_AssetCables_SourceId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "SourceId", "OrganizationId" });

            migrationBuilder.CreateIndex(
                name: "IX_AssetCables_TargetId_OrganizationId",
                table: "AssetCables",
                columns: new[] { "TargetId", "OrganizationId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AssetCables");
        }
    }
}
