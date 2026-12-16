using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class RackMounts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "RackUnits",
                table: "Assets",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Face",
                table: "AssetRelations",
                type: "character varying(5)",
                maxLength: 5,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "FirstUnit",
                table: "AssetRelations",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Height",
                table: "AssetRelations",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AssetRelations_TargetId",
                table: "AssetRelations",
                column: "TargetId",
                unique: true,
                filter: "\"Kind\" = 'rackMount'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AssetRelations_TargetId",
                table: "AssetRelations");

            migrationBuilder.DropColumn(
                name: "RackUnits",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "Face",
                table: "AssetRelations");

            migrationBuilder.DropColumn(
                name: "FirstUnit",
                table: "AssetRelations");

            migrationBuilder.DropColumn(
                name: "Height",
                table: "AssetRelations");
        }
    }
}
