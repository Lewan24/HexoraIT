using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class AddPublicAuditSharing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AuditShareBlocks",
                columns: table => new
                {
                    LinkId = table.Column<Guid>(type: "uuid", nullable: false),
                    Address = table.Column<string>(type: "text", nullable: false),
                    Failures = table.Column<int>(type: "integer", nullable: false),
                    WindowEndsAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    BlockedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    BlockedUntil = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Permanent = table.Column<bool>(type: "boolean", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareBlocks", x => new { x.LinkId, x.Address });
                });

            migrationBuilder.CreateTable(
                name: "AuditShareEvents",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    LinkId = table.Column<Guid>(type: "uuid", nullable: false),
                    SessionId = table.Column<Guid>(type: "uuid", nullable: true),
                    EntryId = table.Column<Guid>(type: "uuid", nullable: true),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: true),
                    Address = table.Column<string>(type: "text", nullable: false),
                    UserAgent = table.Column<string>(type: "text", nullable: false),
                    Action = table.Column<string>(type: "text", nullable: false),
                    Outcome = table.Column<string>(type: "text", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareEvents", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "AuditShareLinks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    AuditId = table.Column<Guid>(type: "uuid", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    PublicTitle = table.Column<string>(type: "text", nullable: false),
                    PublicDescription = table.Column<string>(type: "text", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Enabled = table.Column<bool>(type: "boolean", nullable: false),
                    Revoked = table.Column<bool>(type: "boolean", nullable: false),
                    Preview = table.Column<bool>(type: "boolean", nullable: false),
                    Download = table.Column<bool>(type: "boolean", nullable: false),
                    Archive = table.Column<bool>(type: "boolean", nullable: false),
                    DownloadLimit = table.Column<int>(type: "integer", nullable: true),
                    DownloadsUsed = table.Column<int>(type: "integer", nullable: false),
                    AllowedIps = table.Column<string[]>(type: "text[]", nullable: false),
                    DenialRedirect = table.Column<string>(type: "text", nullable: true),
                    Salt = table.Column<byte[]>(type: "bytea", nullable: false),
                    Iterations = table.Column<int>(type: "integer", nullable: false),
                    WrappedKey = table.Column<byte[]>(type: "bytea", nullable: false),
                    Generation = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareLinks", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AuditShareLinks_OrganizationAudits_AuditId",
                        column: x => x.AuditId,
                        principalTable: "OrganizationAudits",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AuditShareRates",
                columns: table => new
                {
                    Key = table.Column<string>(type: "text", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Count = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareRates", x => x.Key);
                });

            migrationBuilder.CreateTable(
                name: "AuditShareEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    LinkId = table.Column<Guid>(type: "uuid", nullable: false),
                    MaterialId = table.Column<Guid>(type: "uuid", nullable: false),
                    ParentId = table.Column<Guid>(type: "uuid", nullable: true),
                    VersionId = table.Column<Guid>(type: "uuid", nullable: true),
                    Metadata = table.Column<byte[]>(type: "bytea", nullable: false),
                    WrappedKey = table.Column<byte[]>(type: "bytea", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareEntries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AuditShareEntries_AuditMaterialVersions_VersionId",
                        column: x => x.VersionId,
                        principalTable: "AuditMaterialVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_AuditShareEntries_AuditShareLinks_LinkId",
                        column: x => x.LinkId,
                        principalTable: "AuditShareLinks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "AuditShareSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    LinkId = table.Column<Guid>(type: "uuid", nullable: false),
                    Generation = table.Column<Guid>(type: "uuid", nullable: false),
                    TokenHash = table.Column<byte[]>(type: "bytea", nullable: false),
                    ExpiresAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Address = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditShareSessions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AuditShareSessions_AuditShareLinks_LinkId",
                        column: x => x.LinkId,
                        principalTable: "AuditShareLinks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareEntries_LinkId_ParentId",
                table: "AuditShareEntries",
                columns: new[] { "LinkId", "ParentId" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareEntries_VersionId",
                table: "AuditShareEntries",
                column: "VersionId");

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareEvents_CreatedAt",
                table: "AuditShareEvents",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareEvents_LinkId_CreatedAt_Id",
                table: "AuditShareEvents",
                columns: new[] { "LinkId", "CreatedAt", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareLinks_AuditId_CreatedAt",
                table: "AuditShareLinks",
                columns: new[] { "AuditId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareLinks_Code",
                table: "AuditShareLinks",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareRates_ExpiresAt",
                table: "AuditShareRates",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareSessions_ExpiresAt",
                table: "AuditShareSessions",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareSessions_LinkId",
                table: "AuditShareSessions",
                column: "LinkId");

            migrationBuilder.CreateIndex(
                name: "IX_AuditShareSessions_TokenHash",
                table: "AuditShareSessions",
                column: "TokenHash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AuditShareBlocks");

            migrationBuilder.DropTable(
                name: "AuditShareEntries");

            migrationBuilder.DropTable(
                name: "AuditShareEvents");

            migrationBuilder.DropTable(
                name: "AuditShareRates");

            migrationBuilder.DropTable(
                name: "AuditShareSessions");

            migrationBuilder.DropTable(
                name: "AuditShareLinks");
        }
    }
}
