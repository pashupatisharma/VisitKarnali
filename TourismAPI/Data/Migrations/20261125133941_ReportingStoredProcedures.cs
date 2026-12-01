using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TourismAPI.Data.Migrations
{
    /// <summary>
    /// Reporting stored procedures (Chapter 6 – "Stored Procedures") for use by SQL Server Reporting Services,
    /// Excel, or DBA tooling. The API itself computes the same figures through EF Core (see ReportService).
    /// </summary>
    public partial class ReportingStoredProcedures : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_GetDashboardSummary', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_GetDashboardSummary;");
            migrationBuilder.Sql("""
                CREATE PROCEDURE dbo.sp_GetDashboardSummary
                AS
                BEGIN
                    SET NOCOUNT ON;
                    SELECT
                        (SELECT COUNT(*) FROM dbo.TourismDestination WHERE IsDeleted = 0 AND Status = 2)                    AS PublishedDestinations,
                        (SELECT COUNT(*) FROM dbo.HomestayMaster    WHERE IsDeleted = 0 AND Status = 1)                    AS ApprovedHomestays,
                        (SELECT COUNT(*) FROM dbo.HomestayMaster    WHERE IsDeleted = 0 AND Status = 0)                    AS HomestaysAwaitingApproval,
                        (SELECT COUNT(*) FROM dbo.BookingMaster     WHERE IsDeleted = 0)                                   AS TotalBookings,
                        (SELECT COUNT(*) FROM dbo.BookingMaster     WHERE IsDeleted = 0 AND BookingStatus = 0)             AS PendingBookings,
                        (SELECT ISNULL(SUM(TotalAmount), 0) FROM dbo.BookingMaster
                            WHERE IsDeleted = 0 AND BookingStatus IN (1, 4, 5)
                              AND CreatedAt >= DATEFROMPARTS(YEAR(SYSUTCDATETIME()), MONTH(SYSUTCDATETIME()), 1))  AS RevenueThisMonth,
                        (SELECT COUNT(*) FROM dbo.Complaints        WHERE IsDeleted = 0 AND Status NOT IN (3, 7))          AS OpenComplaints,
                        (SELECT COUNT(*) FROM dbo.Inquiries         WHERE IsDeleted = 0 AND Status = 0)                    AS NewInquiries,
                        (SELECT COUNT(DISTINCT ISNULL(VisitorId, IpAddress)) FROM dbo.VisitorLogs)                         AS TotalVisitors;
                END
                """);

            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_MonthlyTourismReport', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_MonthlyTourismReport;");
            migrationBuilder.Sql("""
                CREATE PROCEDURE dbo.sp_MonthlyTourismReport
                    @Year INT
                AS
                BEGIN
                    SET NOCOUNT ON;
                    DECLARE @Start DATE = DATEFROMPARTS(@Year, 1, 1), @End DATE = DATEFROMPARTS(@Year + 1, 1, 1);

                    WITH Months AS (SELECT 1 AS M UNION ALL SELECT M + 1 FROM Months WHERE M < 12)
                    SELECT
                        m.M AS [Month],
                        DATENAME(MONTH, DATEFROMPARTS(@Year, m.M, 1)) AS MonthName,
                        ISNULL(v.Visitors, 0)  AS Visitors,
                        ISNULL(b.Bookings, 0)  AS Bookings,
                        ISNULL(b.Guests, 0)    AS Guests,
                        ISNULL(b.Nights, 0)    AS Nights,
                        ISNULL(b.Revenue, 0)   AS Revenue,
                        ISNULL(i.Inquiries, 0) AS Inquiries,
                        ISNULL(c.Complaints, 0) AS Complaints
                    FROM Months m
                    LEFT JOIN (SELECT MONTH(TimestampUtc) AS M, COUNT(DISTINCT ISNULL(VisitorId, IpAddress)) AS Visitors
                               FROM dbo.VisitorLogs WHERE TimestampUtc >= @Start AND TimestampUtc < @End GROUP BY MONTH(TimestampUtc)) v ON v.M = m.M
                    LEFT JOIN (SELECT MONTH(CheckIn) AS M, COUNT(*) AS Bookings, SUM(NumberOfGuests) AS Guests, SUM(Nights) AS Nights, SUM(TotalAmount) AS Revenue
                               FROM dbo.BookingMaster WHERE IsDeleted = 0 AND BookingStatus IN (1, 4, 5) AND CheckIn >= @Start AND CheckIn < @End
                               GROUP BY MONTH(CheckIn)) b ON b.M = m.M
                    LEFT JOIN (SELECT MONTH(CreatedAt) AS M, COUNT(*) AS Inquiries
                               FROM dbo.Inquiries WHERE IsDeleted = 0 AND CreatedAt >= @Start AND CreatedAt < @End GROUP BY MONTH(CreatedAt)) i ON i.M = m.M
                    LEFT JOIN (SELECT MONTH(CreatedAt) AS M, COUNT(*) AS Complaints
                               FROM dbo.Complaints WHERE IsDeleted = 0 AND CreatedAt >= @Start AND CreatedAt < @End GROUP BY MONTH(CreatedAt)) c ON c.M = m.M
                    ORDER BY m.M;
                END
                """);

            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_HomestayOccupancyReport', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_HomestayOccupancyReport;");
            migrationBuilder.Sql("""
                CREATE PROCEDURE dbo.sp_HomestayOccupancyReport
                    @From DATE,
                    @To   DATE  -- inclusive
                AS
                BEGIN
                    SET NOCOUNT ON;
                    DECLARE @ToExcl DATE = DATEADD(DAY, 1, @To);
                    DECLARE @Days INT = DATEDIFF(DAY, @From, @ToExcl);

                    SELECT
                        h.Id AS HomestayId,
                        h.PropertyName,
                        r.Rooms,
                        r.Rooms * @Days AS AvailableRoomNights,
                        ISNULL(b.BookedNights, 0) AS BookedRoomNights,
                        CAST(CASE WHEN r.Rooms * @Days = 0 THEN 0
                                  ELSE ISNULL(b.BookedNights, 0) * 100.0 / (r.Rooms * @Days) END AS DECIMAL(5, 2)) AS OccupancyPercent,
                        ISNULL(b.Revenue, 0) AS Revenue
                    FROM dbo.HomestayMaster h
                    CROSS APPLY (SELECT COUNT(*) AS Rooms FROM dbo.RoomMaster rm WHERE rm.HomestayId = h.Id AND rm.IsDeleted = 0 AND rm.Status = 0) r
                    OUTER APPLY (
                        SELECT SUM(n.Nights) AS BookedNights, SUM(n.Nights * bk.PricePerNight) AS Revenue
                        FROM dbo.BookingMaster bk
                        CROSS APPLY (SELECT DATEDIFF(DAY,
                                        CASE WHEN bk.CheckIn  > @From   THEN bk.CheckIn  ELSE @From   END,
                                        CASE WHEN bk.CheckOut < @ToExcl THEN bk.CheckOut ELSE @ToExcl END) AS Nights) n
                        WHERE bk.HomestayId = h.Id AND bk.IsDeleted = 0 AND bk.BookingStatus IN (1, 4, 5)
                          AND bk.CheckIn < @ToExcl AND bk.CheckOut > @From) b
                    WHERE h.IsDeleted = 0 AND h.Status = 1
                    ORDER BY OccupancyPercent DESC;
                END
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_HomestayOccupancyReport', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_HomestayOccupancyReport;");
            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_MonthlyTourismReport', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_MonthlyTourismReport;");
            migrationBuilder.Sql("IF OBJECT_ID(N'dbo.sp_GetDashboardSummary', N'P') IS NOT NULL DROP PROCEDURE dbo.sp_GetDashboardSummary;");
        }
    }
}
