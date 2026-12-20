using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace XcLib.Data.Postgres.Xaticraft.Migrations
{
    /// <inheritdoc />
    public partial class InStokCol : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "in_stock",
                table: "product_metadata",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "in_stock",
                table: "product_metadata");
        }
    }
}
