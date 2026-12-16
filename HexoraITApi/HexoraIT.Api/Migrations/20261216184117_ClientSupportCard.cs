using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class ClientSupportCard : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SupportCardJson",
                table: "UserOrganizations",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "ClientEditLocked",
                table: "Tasks",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("""
                UPDATE "Tasks" SET "ClientEditLocked" = TRUE
                WHERE "Status" <> 0 OR TRIM("Assignee") <> ''
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SupportCardJson",
                table: "UserOrganizations");

            migrationBuilder.DropColumn(
                name: "ClientEditLocked",
                table: "Tasks");
        }
    }
}
