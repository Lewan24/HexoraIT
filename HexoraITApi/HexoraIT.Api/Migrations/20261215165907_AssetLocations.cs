using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AssetLocations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "LocationId",
                table: "Assets",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OriginalLocation",
                table: "Assets",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "AssetLocations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ParentId = table.Column<Guid>(type: "uuid", nullable: true),
                    Name = table.Column<string>(type: "character varying(96)", maxLength: 96, nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    SortIndex = table.Column<int>(type: "integer", nullable: true),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AssetLocations", x => x.Id);
                    table.UniqueConstraint("AK_AssetLocations_Id_OrganizationId", x => new { x.Id, x.OrganizationId });
                    table.ForeignKey(
                        name: "FK_AssetLocations_AssetLocations_ParentId_OrganizationId",
                        columns: x => new { x.ParentId, x.OrganizationId },
                        principalTable: "AssetLocations",
                        principalColumns: new[] { "Id", "OrganizationId" });
                    table.ForeignKey(
                        name: "FK_AssetLocations_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Assets_LocationId_OrganizationId",
                table: "Assets",
                columns: new[] { "LocationId", "OrganizationId" });

            migrationBuilder.CreateIndex(
                name: "IX_AssetLocations_OrganizationId_ParentId_Name",
                table: "AssetLocations",
                columns: new[] { "OrganizationId", "ParentId", "Name" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.CreateIndex(
                name: "IX_AssetLocations_ParentId_OrganizationId",
                table: "AssetLocations",
                columns: new[] { "ParentId", "OrganizationId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Assets_AssetLocations_LocationId_OrganizationId",
                table: "Assets",
                columns: new[] { "LocationId", "OrganizationId" },
                principalTable: "AssetLocations",
                principalColumns: new[] { "Id", "OrganizationId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Assets_AssetLocations_LocationId_OrganizationId",
                table: "Assets");

            migrationBuilder.DropTable(
                name: "AssetLocations");

            migrationBuilder.DropIndex(
                name: "IX_Assets_LocationId_OrganizationId",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "LocationId",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "OriginalLocation",
                table: "Assets");
        }
    }
}
