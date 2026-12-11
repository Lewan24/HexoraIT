using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class PasswordVaultFoldersAndTrash : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DeletedAt",
                table: "Passwords",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "FolderId",
                table: "Passwords",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PasswordFolders",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OrganizationId = table.Column<Guid>(type: "uuid", nullable: false),
                    ParentId = table.Column<Guid>(type: "uuid", nullable: true),
                    Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PasswordFolders", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PasswordFolders_Organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "Organizations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_PasswordFolders_PasswordFolders_ParentId",
                        column: x => x.ParentId,
                        principalTable: "PasswordFolders",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Passwords_DeletedAt",
                table: "Passwords",
                column: "DeletedAt",
                filter: "\"DeletedAt\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Passwords_FolderId",
                table: "Passwords",
                column: "FolderId");

            migrationBuilder.CreateIndex(
                name: "IX_PasswordFolders_OrganizationId_ParentId",
                table: "PasswordFolders",
                columns: new[] { "OrganizationId", "ParentId" });

            migrationBuilder.CreateIndex(
                name: "IX_PasswordFolders_ParentId",
                table: "PasswordFolders",
                column: "ParentId");

            migrationBuilder.AddForeignKey(
                name: "FK_Passwords_PasswordFolders_FolderId",
                table: "Passwords",
                column: "FolderId",
                principalTable: "PasswordFolders",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Passwords_PasswordFolders_FolderId",
                table: "Passwords");

            migrationBuilder.DropTable(
                name: "PasswordFolders");

            migrationBuilder.DropIndex(
                name: "IX_Passwords_DeletedAt",
                table: "Passwords");

            migrationBuilder.DropIndex(
                name: "IX_Passwords_FolderId",
                table: "Passwords");

            migrationBuilder.DropColumn(
                name: "DeletedAt",
                table: "Passwords");

            migrationBuilder.DropColumn(
                name: "FolderId",
                table: "Passwords");
        }
    }
}
