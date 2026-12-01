using System.ComponentModel.DataAnnotations;

namespace TourismAPI.DTOs;

public record TrackVisitRequest(
    [Required, MaxLength(500)] string Path,
    [MaxLength(50)] string? PageType,
    int? EntityId,
    [MaxLength(64)] string? VisitorId,
    [MaxLength(500)] string? Referrer);

public record PublicStats(int Destinations, int Homestays, int Rooms, int UpcomingEvents, int VisitorsThisYear, int GuestsHosted, decimal AverageHomestayRating);

public record LabelValue(string Label, decimal Value);
public record SeriesPoint(string Period, decimal Value);

public record DashboardSummary(
    int TotalVisitors, int VisitorsToday, int TotalBookings, int TotalHomestays, int TotalDestinations, int TotalEvents,
    int TotalUsers, decimal RevenueThisMonth,
    PendingCounts Pending,
    IReadOnlyList<BookingDto> RecentBookings,
    IReadOnlyList<RecentComplaint> RecentComplaints,
    IReadOnlyList<SeriesPoint> BookingsLast12Months,
    IReadOnlyList<SeriesPoint> VisitorsLast30Days,
    IReadOnlyList<LabelValue> BookingsByStatus,
    IReadOnlyList<LabelValue> DestinationsByCategory,
    IReadOnlyList<CalendarEntry> Calendar);

public record PendingCounts(int HomestayApprovals, int BookingRequests, int OpenComplaints, int NewInquiries, int PendingReviews, int ContentAwaitingApproval);

public record RecentComplaint(int Id, string TrackingNumber, string Title, string Status, string Priority, DateTime CreatedAt);

public record CalendarEntry(DateOnly Date, string Type, string Title, int? ReferenceId);

public record OwnerDashboard(
    int Homestays, int Rooms, int PendingRequests, int UpcomingCheckIns, int CurrentGuests, decimal RevenueThisMonth,
    decimal AverageRating, int ReviewCount, int NewInquiries,
    IReadOnlyList<BookingDto> RecentBookings, IReadOnlyList<CalendarEntry> Calendar,
    IReadOnlyList<SeriesPoint> BookingsLast12Months);

public class ReportRange
{
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    /// <summary>"json" (default) or "csv".</summary>
    public string? Format { get; set; }

    public (DateOnly From, DateOnly To) Resolve(int defaultDays = 30)
    {
        var to = To ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var from = From ?? to.AddDays(-defaultDays + 1);
        if (from > to) (from, to) = (to, from);
        return (from, to);
    }
}

public record VisitorStatsRow(DateOnly Date, int PageViews, int UniqueVisitors);
public record VisitorStatsReport(DateOnly From, DateOnly To, int TotalPageViews, int UniqueVisitors,
    IReadOnlyList<VisitorStatsRow> Daily, IReadOnlyList<LabelValue> ByPageType, IReadOnlyList<LabelValue> TopPages);

public record BookingReportRow(string HomestayName, int Bookings, int Confirmed, int Completed, int Cancelled, int Rejected, int Guests, int Nights, decimal Revenue);
public record BookingReport(DateOnly From, DateOnly To, int TotalBookings, decimal TotalRevenue, int TotalGuests,
    IReadOnlyList<LabelValue> ByStatus, IReadOnlyList<LabelValue> ByNationality, IReadOnlyList<BookingReportRow> ByHomestay);

public record MonthlyTourismRow(int Month, string MonthName, int Visitors, int Bookings, int Guests, int Nights, decimal Revenue,
    int Inquiries, int Complaints, int Events, int EventParticipants);
public record MonthlyTourismReport(int Year, IReadOnlyList<MonthlyTourismRow> Months);

public record DestinationPopularityRow(int Id, string Name, string Category, int ViewsInPeriod, int TotalViews, int Inquiries);

public record OccupancyRow(int HomestayId, string HomestayName, int Rooms, int AvailableRoomNights, int BookedRoomNights, decimal OccupancyPercent, decimal Revenue);

public record UserActivityRow(int? UserId, string Username, string? Role, int Logins, int FailedLogins, int Actions, DateTime? LastActivity);

public record InquiryReport(DateOnly From, DateOnly To, int Total, IReadOnlyList<LabelValue> ByStatus, double? AverageResponseHours,
    IReadOnlyList<LabelValue> ByHomestay, IReadOnlyList<LabelValue> ByDestination, IReadOnlyList<LabelValue> ByCountry);

public record EventParticipationRow(int EventId, string EventName, string EventType, DateTime StartDate, int Registrations, int Participants, int? Capacity);

public record ComplaintReport(DateOnly From, DateOnly To, int Total, IReadOnlyList<LabelValue> ByStatus, IReadOnlyList<LabelValue> ByCategory,
    IReadOnlyList<LabelValue> ByDepartment, double? AverageResolutionHours, double? AverageFeedbackRating);
