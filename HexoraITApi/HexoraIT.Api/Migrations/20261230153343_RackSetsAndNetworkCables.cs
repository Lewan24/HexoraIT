using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class RackSetsAndNetworkCables : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "RackPosition",
                table: "Assets",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RackSet",
                table: "Assets",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "PortColor",
                table: "AssetCables",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "RackPosition",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "RackSet",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "PortColor",
                table: "AssetCables");
        }
    }
}
