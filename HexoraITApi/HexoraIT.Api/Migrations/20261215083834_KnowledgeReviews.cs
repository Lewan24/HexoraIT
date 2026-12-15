using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace HexoraITApi.Migrations
{
    /// <inheritdoc />
    public partial class KnowledgeReviews : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ChangeToken",
                table: "KnowledgeArticles",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddColumn<DateOnly>(
                name: "NextReview",
                table: "KnowledgeArticles",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Owner",
                table: "KnowledgeArticles",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "RequiresReview",
                table: "KnowledgeArticles",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "ReviewDays",
                table: "KnowledgeArticles",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "State",
                table: "KnowledgeArticles",
                type: "text",
                nullable: false,
                defaultValue: "published");

            migrationBuilder.AddColumn<string>(
                name: "Steps",
                table: "KnowledgeArticles",
                type: "jsonb",
                nullable: false,
                defaultValue: "[]");

            migrationBuilder.AddColumn<DateTime>(
                name: "VerifiedAt",
                table: "KnowledgeArticles",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "KnowledgeArticles",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.CreateTable(
                name: "KnowledgeRecord",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ArticleId = table.Column<Guid>(type: "uuid", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    Kind = table.Column<string>(type: "text", nullable: false),
                    Actor = table.Column<string>(type: "text", nullable: false),
                    At = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    Snapshot = table.Column<string>(type: "text", nullable: false),
                    Confirmations = table.Column<string>(type: "text", nullable: false),
                    CompletedSteps = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_KnowledgeRecord", x => x.Id);
                    table.ForeignKey(
                        name: "FK_KnowledgeRecord_KnowledgeArticles_ArticleId",
                        column: x => x.ArticleId,
                        principalTable: "KnowledgeArticles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_KnowledgeRecord_ArticleId_At",
                table: "KnowledgeRecord",
                columns: new[] { "ArticleId", "At" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "KnowledgeRecord");

            migrationBuilder.DropColumn(
                name: "ChangeToken",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "NextReview",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "Owner",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "RequiresReview",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "ReviewDays",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "State",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "Steps",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "VerifiedAt",
                table: "KnowledgeArticles");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "KnowledgeArticles");
        }
    }
}
