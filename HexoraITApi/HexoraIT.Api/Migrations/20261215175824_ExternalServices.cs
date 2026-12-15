using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class ExternalServices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Renewals",
                table: "Contracts",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'");

            migrationBuilder.AddColumn<string>(
                name: "Service",
                table: "Contracts",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ServiceVersion",
                table: "Contracts",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Renewals",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "Service",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "ServiceVersion",
                table: "Contracts");
        }
    }
}
