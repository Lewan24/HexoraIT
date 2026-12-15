using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AssetRelations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "AK_Assets_Id_OrganizationId",
                table: "Assets",
                columns: new[] { "Id", "OrganizationId" });

            migrationBuilder.CreateTable(
                name: "AssetRelations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    SourceId = table.Column<Guid>(type: "uuid", nullable: false),
                    TargetId = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AssetRelations", x => x.Id);
                    table.CheckConstraint("CK_AssetRelations_Distinct", "\"SourceId\" <> \"TargetId\"");
                    table.ForeignKey(
                        name: "FK_AssetRelations_Assets_SourceId_OrganizationId",
                        columns: x => new { x.SourceId, x.OrganizationId },
                        principalTable: "Assets",
                        principalColumns: new[] { "Id", "OrganizationId" });
                    table.ForeignKey(
                        name: "FK_AssetRelations_Assets_TargetId_OrganizationId",
                        columns: x => new { x.TargetId, x.OrganizationId },
                        principalTable: "Assets",
                        principalColumns: new[] { "Id", "OrganizationId" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_AssetRelations_SourceId_OrganizationId",
                table: "AssetRelations",
                columns: new[] { "SourceId", "OrganizationId" });

            migrationBuilder.CreateIndex(
                name: "IX_AssetRelations_SourceId_TargetId_Kind",
                table: "AssetRelations",
                columns: new[] { "SourceId", "TargetId", "Kind" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AssetRelations_TargetId_OrganizationId",
                table: "AssetRelations",
                columns: new[] { "TargetId", "OrganizationId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AssetRelations");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_Assets_Id_OrganizationId",
                table: "Assets");
        }
    }
}
