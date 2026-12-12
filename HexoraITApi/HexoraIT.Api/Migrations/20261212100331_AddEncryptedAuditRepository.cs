using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AddEncryptedAuditRepository : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AuditKeys",
                columns: table => new
                {
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    KeyId = table.Column<Guid>(type: "uuid", nullable: false),
                    Generation = table.Column<Guid>(type: "uuid", nullable: false),
                    Salt = table.Column<byte[]>(type: "bytea", nullable: false),
                    Iterations = table.Column<int>(type: "integer", nullable: false),
                    WrappedKey = table.Column<byte[]>(type: "bytea", nullable: false),
                    UsedBytes = table.Column<long>(type: "bigint", nullable: false),
                    ItemCount = table.Column<int>(type: "integer", nullable: false),
                    Revision = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditKeys", x => x.AuditId);
                    table.ForeignKey(
                        name: "FK_AuditKeys_OrganizationAudits_AuditId",
                        column: x => x.AuditId,
                        principalTable: "OrganizationAudits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AuditRevokedLogins",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditRevokedLogins", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AuditMaterials",
                columns: table => new
                {
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ParentId = table.Column<Guid>(type: "uuid", nullable: true),
                    IsFolder = table.Column<bool>(type: "boolean", nullable: false),
                    NameIndex = table.Column<byte[]>(type: "bytea", nullable: false),
                    Metadata = table.Column<byte[]>(type: "bytea", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditMaterials", x => new { x.AuditId, x.Id });
                    table.ForeignKey(
                        name: "FK_AuditMaterials_AuditKeys_AuditId",
                        column: x => x.AuditId,
                        principalTable: "AuditKeys",
                        principalColumn: "AuditId",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AuditMaterials_AuditMaterials_AuditId_ParentId",
                        columns: x => new { x.AuditId, x.ParentId },
                        principalTable: "AuditMaterials",
                        principalColumns: new[] { "AuditId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AuditUnlockSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<Guid>(type: "uuid", nullable: false),
                    LoginId = table.Column<Guid>(type: "uuid", nullable: false),
                    Generation = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<byte[]>(type: "bytea", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    LastUsedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    AbsoluteExpiry = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditUnlockSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AuditUnlockSessions_AuditKeys_AuditId",
                        column: x => x.AuditId,
                        principalTable: "AuditKeys",
                        principalColumn: "AuditId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AuditMaterialVersions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    MaterialId = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<int>(type: "integer", nullable: false),
                    Size = table.Column<long>(type: "bigint", nullable: false),
                    Sha256 = table.Column<byte[]>(type: "bytea", nullable: false),
                    WrappedKey = table.Column<byte[]>(type: "bytea", nullable: false),
                    KeyId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditMaterialVersions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AuditMaterialVersions_AuditMaterials_AuditId_MaterialId",
                        columns: x => new { x.AuditId, x.MaterialId },
                        principalTable: "AuditMaterials",
                        principalColumns: new[] { "AuditId", "Id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditMaterials_AuditId_NameIndex",
                table: "AuditMaterials",
                columns: new[] { "AuditId", "NameIndex" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AuditMaterials_AuditId_ParentId",
                table: "AuditMaterials",
                columns: new[] { "AuditId", "ParentId" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditMaterialVersions_AuditId_MaterialId_Number",
                table: "AuditMaterialVersions",
                columns: new[] { "AuditId", "MaterialId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AuditRevokedLogins_ExpiresAt",
                table: "AuditRevokedLogins",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_AuditUnlockSessions_AuditId",
                table: "AuditUnlockSessions",
                column: "AuditId");

            migrationBuilder.CreateIndex(
                name: "IX_AuditUnlockSessions_ExpiresAt",
                table: "AuditUnlockSessions",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_AuditUnlockSessions_LoginId_AuditId",
                table: "AuditUnlockSessions",
                columns: new[] { "LoginId", "AuditId" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditUnlockSessions_TokenHash",
                table: "AuditUnlockSessions",
                column: "TokenHash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AuditMaterialVersions");

            migrationBuilder.DropTable(
                name: "AuditRevokedLogins");

            migrationBuilder.DropTable(
                name: "AuditUnlockSessions");

            migrationBuilder.DropTable(
                name: "AuditMaterials");

            migrationBuilder.DropTable(
                name: "AuditKeys");
        }
    }
}
