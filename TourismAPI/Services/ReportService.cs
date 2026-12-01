using System.Globalization;
using Microsoft.EntityFrameworkCore;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IReportService
{
    Task TrackVisitAsync(TrackVisitRequest req, CancellationToken ct = default);
    Task<PublicStats> GetPublicStatsAsync(CancellationToken ct = default);
    Task<DashboardSummary> GetDashboardAsync(CancellationToken ct = default);
    Task<OwnerDashboard> GetOwnerDashboardAsync(CancellationToken ct = default);

    Task<VisitorStatsReport> VisitorStatsAsync(ReportRange r, CancellationToken ct = default);
    Task<BookingReport> BookingReportAsync(ReportRange r, CancellationToken ct = default);
    Task<MonthlyTourismReport> MonthlyTourismAsync(int year, CancellationToken ct = default);
    Task<IReadOnlyList<DestinationPopularityRow>> DestinationPopularityAsync(ReportRange r, CancellationToken ct = default);
    Task<IReadOnlyList<OccupancyRow>> HomestayOccupancyAsync(ReportRange r, CancellationToken ct = default);
    Task<IReadOnlyList<UserActivityRow>> UserActivityAsync(ReportRange r, CancellationToken ct = default);
    Task<InquiryReport> InquiryReportAsync(ReportRange r, CancellationToken ct = default);
    Task<IReadOnlyList<EventParticipationRow>> EventParticipationAsync(ReportRange r, CancellationToken ct = default);
    Task<ComplaintReport> ComplaintReportAsync(ReportRange r, CancellationToken ct = default);
}

/// <summary>Dashboard &amp; Reporting and Analytics &amp; Statistics modules.</summary>
public class ReportService(TourismDbContext db, ICurrentUser currentUser) : IReportService
{
    private static readonly BookingStatus[] RevenueStatuses = [BookingStatus.Confirmed, BookingStatus.CheckedIn, BookingStatus.Completed];

    private static DateTime Start(DateOnly d) => d.ToDateTime(TimeOnly.MinValue);
    private static DateTime EndExclusive(DateOnly d) => d.AddDays(1).ToDateTime(TimeOnly.MinValue);
    private static string Truncate(string? s, int n) => string.IsNullOrEmpty(s) ? "" : s.Length > n ? s[..n] : s;

    public async Task TrackVisitAsync(TrackVisitRequest r, CancellationToken ct = default)
    {
        db.VisitorLogs.Add(new VisitorLog
        {
            Path = Truncate(r.Path, 500),
            PageType = r.PageType?.ToLowerInvariant(),
            EntityId = r.EntityId,
            VisitorId = r.VisitorId,
            Referrer = r.Referrer,
            IpAddress = currentUser.IpAddress,
            UserAgent = currentUser.UserAgent
        });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>"Tourism Statistics" block on the public home page.</summary>
    public async Task<PublicStats> GetPublicStatsAsync(CancellationToken ct = default)
    {
        var yearStart = new DateTime(DateTime.UtcNow.Year, 1, 1);
        var today = DateTime.UtcNow.Date;
        return new PublicStats(
            await db.Destinations.CountAsync(d => d.Status == ContentStatus.Published, ct),
            await db.Homestays.CountAsync(h => h.Status == HomestayStatus.Approved, ct),
            await db.Rooms.CountAsync(r => r.Homestay.Status == HomestayStatus.Approved && r.Status == RoomStatus.Available, ct),
            await db.Events.CountAsync(e => e.Status == ContentStatus.Published && (e.EndDate ?? e.StartDate) >= today, ct),
            await db.VisitorLogs.Where(v => v.TimestampUtc >= yearStart).Select(v => v.VisitorId ?? v.IpAddress).Distinct().CountAsync(ct),
            await db.Bookings.Where(b => b.BookingStatus == BookingStatus.Completed || b.BookingStatus == BookingStatus.CheckedIn).SumAsync(b => (int?)b.NumberOfGuests, ct) ?? 0,
            Math.Round(await db.Homestays.Where(h => h.Status == HomestayStatus.Approved && h.ReviewCount > 0).AverageAsync(h => (decimal?)h.AverageRating, ct) ?? 0, 2));
    }

    public async Task<DashboardSummary> GetDashboardAsync(CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var today = now.Date;
        var monthStart = new DateTime(now.Year, now.Month, 1);
        var todayDate = DateOnly.FromDateTime(now);

        var pending = new PendingCounts(
            await db.Homestays.CountAsync(h => h.Status == HomestayStatus.PendingApproval, ct),
            await db.Bookings.CountAsync(b => b.BookingStatus == BookingStatus.Pending, ct),
            await db.Complaints.CountAsync(c => c.Status != ComplaintStatus.Closed && c.Status != ComplaintStatus.Rejected, ct),
            await db.Inquiries.CountAsync(i => i.Status == InquiryStatus.New, ct),
            await db.Reviews.CountAsync(r => r.Status == ReviewStatus.Pending, ct),
            await db.Destinations.CountAsync(d => d.Status == ContentStatus.PendingApproval, ct) +
            await db.ContentPosts.CountAsync(p => p.Status == ContentStatus.PendingApproval, ct) +
            await db.Events.CountAsync(e => e.Status == ContentStatus.PendingApproval, ct));

        var recentBookings = await db.Bookings.AsNoTracking().OrderByDescending(b => b.CreatedAt).Take(8)
            .Select(b => new BookingDto(b.Id, b.BookingNumber, b.HomestayId, b.Homestay.PropertyName, b.Homestay.ContactNo, b.RoomId, b.Room.RoomName, b.Room.RoomType,
                b.TouristUserId, b.GuestName, b.Contact, b.Email, b.Nationality, b.NumberOfGuests, b.CheckIn, b.CheckOut, b.Nights, b.PricePerNight,
                b.TotalAmount, b.SpecialRequest, b.BookingStatus, b.PaymentStatus, b.PaymentMethod, b.PaymentReference, b.OwnerRemarks,
                b.AlternativeSuggestion, b.RespondedAt, b.CheckedInAt, b.CompletedAt, b.CancelledAt, b.CancellationReason, false, b.CreatedAt))
            .ToListAsync(ct);

        var recentComplaints = (await db.Complaints.AsNoTracking().OrderByDescending(c => c.CreatedAt).Take(8)
                .Select(c => new { c.Id, c.TrackingNumber, c.Title, c.Status, c.Priority, c.CreatedAt }).ToListAsync(ct))
            .Select(c => new RecentComplaint(c.Id, c.TrackingNumber, c.Title, c.Status.ToString(), c.Priority.ToString(), c.CreatedAt)).ToList();

        var calendar = await BuildCalendarAsync(db.Bookings.AsNoTracking(), todayDate, ct);

        return new DashboardSummary(
            await db.VisitorLogs.Select(v => v.VisitorId ?? v.IpAddress).Distinct().CountAsync(ct),
            await db.VisitorLogs.Where(v => v.TimestampUtc >= today).Select(v => v.VisitorId ?? v.IpAddress).Distinct().CountAsync(ct),
            await db.Bookings.CountAsync(ct),
            await db.Homestays.CountAsync(h => h.Status == HomestayStatus.Approved, ct),
            await db.Destinations.CountAsync(d => d.Status == ContentStatus.Published, ct),
            await db.Events.CountAsync(e => e.Status == ContentStatus.Published, ct),
            await db.Users.CountAsync(u => u.IsActive, ct),
            await db.Bookings.Where(b => RevenueStatuses.Contains(b.BookingStatus) && b.CreatedAt >= monthStart).SumAsync(b => (decimal?)b.TotalAmount, ct) ?? 0,
            pending,
            recentBookings,
            recentComplaints,
            await BookingsPerMonthAsync(db.Bookings.AsNoTracking(), ct),
            await VisitorsPerDayAsync(30, ct),
            (await db.Bookings.GroupBy(b => b.BookingStatus).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct))
                .Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            (await db.Destinations.Where(d => d.Status == ContentStatus.Published).GroupBy(d => d.Category).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct))
                .Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            calendar);
    }

    public async Task<OwnerDashboard> GetOwnerDashboardAsync(CancellationToken ct = default)
    {
        var uid = currentUser.UserId ?? throw new Common.AppException("Not authenticated.", 401);
        var now = DateTime.UtcNow;
        var today = DateOnly.FromDateTime(now);
        var monthStart = new DateTime(now.Year, now.Month, 1);
        var homestays = db.Homestays.AsNoTracking().Where(h => h.OwnerUserId == uid);
        var bookings = db.Bookings.AsNoTracking().Where(b => b.Homestay.OwnerUserId == uid);

        var rating = await homestays.Where(h => h.ReviewCount > 0)
            .GroupBy(_ => 1).Select(g => new { Sum = g.Sum(h => h.AverageRating * h.ReviewCount), Count = g.Sum(h => h.ReviewCount) })
            .FirstOrDefaultAsync(ct);

        var recent = await bookings.OrderByDescending(b => b.CreatedAt).Take(10)
            .Select(b => new BookingDto(b.Id, b.BookingNumber, b.HomestayId, b.Homestay.PropertyName, b.Homestay.ContactNo, b.RoomId, b.Room.RoomName, b.Room.RoomType,
                b.TouristUserId, b.GuestName, b.Contact, b.Email, b.Nationality, b.NumberOfGuests, b.CheckIn, b.CheckOut, b.Nights, b.PricePerNight,
                b.TotalAmount, b.SpecialRequest, b.BookingStatus, b.PaymentStatus, b.PaymentMethod, b.PaymentReference, b.OwnerRemarks,
                b.AlternativeSuggestion, b.RespondedAt, b.CheckedInAt, b.CompletedAt, b.CancelledAt, b.CancellationReason, false, b.CreatedAt))
            .ToListAsync(ct);

        return new OwnerDashboard(
            await homestays.CountAsync(ct),
            await db.Rooms.CountAsync(r => r.Homestay.OwnerUserId == uid, ct),
            await bookings.CountAsync(b => b.BookingStatus == BookingStatus.Pending, ct),
            await bookings.CountAsync(b => b.BookingStatus == BookingStatus.Confirmed && b.CheckIn >= today && b.CheckIn <= today.AddDays(7), ct),
            await bookings.Where(b => b.BookingStatus == BookingStatus.CheckedIn).SumAsync(b => (int?)b.NumberOfGuests, ct) ?? 0,
            await bookings.Where(b => RevenueStatuses.Contains(b.BookingStatus) && b.CreatedAt >= monthStart).SumAsync(b => (decimal?)b.TotalAmount, ct) ?? 0,
            rating is { Count: > 0 } ? Math.Round(rating.Sum / rating.Count, 2) : 0,
            rating?.Count ?? 0,
            await db.Inquiries.CountAsync(i => i.Status == InquiryStatus.New && i.Homestay != null && i.Homestay.OwnerUserId == uid, ct),
            recent,
            await BuildCalendarAsync(bookings, today, ct, includeEvents: false),
            await BookingsPerMonthAsync(bookings, ct));
    }

    // ---------------- Reports ----------------

    public async Task<VisitorStatsReport> VisitorStatsAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var logs = db.VisitorLogs.AsNoTracking().Where(v => v.TimestampUtc >= Start(from) && v.TimestampUtc < EndExclusive(to));

        var daily = await logs.GroupBy(v => v.TimestampUtc.Date)
            .Select(g => new { Date = g.Key, Views = g.Count(), Unique = g.Select(v => v.VisitorId ?? v.IpAddress).Distinct().Count() })
            .ToListAsync(ct);
        var byType = await logs.GroupBy(v => v.PageType ?? "other").Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var topPages = await logs.GroupBy(v => v.Path).Select(g => new { g.Key, Count = g.Count() })
            .OrderByDescending(x => x.Count).Take(20).ToListAsync(ct);

        var rows = new List<VisitorStatsRow>();
        for (var d = from; d <= to; d = d.AddDays(1))
        {
            var match = daily.FirstOrDefault(x => DateOnly.FromDateTime(x.Date) == d);
            rows.Add(new VisitorStatsRow(d, match?.Views ?? 0, match?.Unique ?? 0));
        }
        return new VisitorStatsReport(from, to, await logs.CountAsync(ct),
            await logs.Select(v => v.VisitorId ?? v.IpAddress).Distinct().CountAsync(ct), rows,
            byType.OrderByDescending(x => x.Count).Select(x => new LabelValue(x.Key, x.Count)).ToList(),
            topPages.Select(x => new LabelValue(x.Key, x.Count)).ToList());
    }

    public async Task<BookingReport> BookingReportAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var q = ScopeBookings(db.Bookings.AsNoTracking()).Where(b => b.CheckIn >= from && b.CheckIn <= to);

        var byStatus = await q.GroupBy(b => b.BookingStatus).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byNationality = await q.GroupBy(b => b.Nationality ?? "Unspecified").Select(g => new { g.Key, Count = g.Count() })
            .OrderByDescending(x => x.Count).Take(20).ToListAsync(ct);
        var byHomestay = await q.GroupBy(b => b.Homestay.PropertyName).Select(g => new BookingReportRow(
                g.Key, g.Count(),
                g.Count(b => b.BookingStatus == BookingStatus.Confirmed || b.BookingStatus == BookingStatus.CheckedIn),
                g.Count(b => b.BookingStatus == BookingStatus.Completed),
                g.Count(b => b.BookingStatus == BookingStatus.Cancelled),
                g.Count(b => b.BookingStatus == BookingStatus.Rejected),
                g.Sum(b => b.BookingStatus == BookingStatus.Confirmed || b.BookingStatus == BookingStatus.CheckedIn || b.BookingStatus == BookingStatus.Completed ? b.NumberOfGuests : 0),
                g.Sum(b => b.BookingStatus == BookingStatus.Confirmed || b.BookingStatus == BookingStatus.CheckedIn || b.BookingStatus == BookingStatus.Completed ? b.Nights : 0),
                g.Sum(b => b.BookingStatus == BookingStatus.Confirmed || b.BookingStatus == BookingStatus.CheckedIn || b.BookingStatus == BookingStatus.Completed ? b.TotalAmount : 0m)))
            .ToListAsync(ct);
        byHomestay = byHomestay.OrderByDescending(x => x.Bookings).ToList();

        var valid = q.Where(b => RevenueStatuses.Contains(b.BookingStatus));
        return new BookingReport(from, to, await q.CountAsync(ct),
            await valid.SumAsync(b => (decimal?)b.TotalAmount, ct) ?? 0,
            await valid.SumAsync(b => (int?)b.NumberOfGuests, ct) ?? 0,
            byStatus.Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            byNationality.Select(x => new LabelValue(x.Key, x.Count)).ToList(),
            byHomestay);
    }

    public async Task<MonthlyTourismReport> MonthlyTourismAsync(int year, CancellationToken ct = default)
    {
        var start = new DateTime(year, 1, 1);
        var end = start.AddYears(1);
        var dStart = DateOnly.FromDateTime(start);
        var dEnd = DateOnly.FromDateTime(end);

        var visitors = await db.VisitorLogs.Where(v => v.TimestampUtc >= start && v.TimestampUtc < end)
            .GroupBy(v => v.TimestampUtc.Month)
            .Select(g => new { Month = g.Key, Count = g.Select(v => v.VisitorId ?? v.IpAddress).Distinct().Count() }).ToListAsync(ct);
        var bookings = await ScopeBookings(db.Bookings).Where(b => b.CheckIn >= dStart && b.CheckIn < dEnd && RevenueStatuses.Contains(b.BookingStatus))
            .GroupBy(b => b.CheckIn.Month)
            .Select(g => new { Month = g.Key, Count = g.Count(), Guests = g.Sum(b => b.NumberOfGuests), Nights = g.Sum(b => b.Nights), Revenue = g.Sum(b => b.TotalAmount) })
            .ToListAsync(ct);
        var inquiries = await db.Inquiries.Where(i => i.CreatedAt >= start && i.CreatedAt < end)
            .GroupBy(i => i.CreatedAt.Month).Select(g => new { Month = g.Key, Count = g.Count() }).ToListAsync(ct);
        var complaints = await db.Complaints.Where(c => c.CreatedAt >= start && c.CreatedAt < end)
            .GroupBy(c => c.CreatedAt.Month).Select(g => new { Month = g.Key, Count = g.Count() }).ToListAsync(ct);
        var events = await db.Events.Where(e => e.Status == ContentStatus.Published && e.StartDate >= start && e.StartDate < end)
            .GroupBy(e => e.StartDate.Month)
            .Select(g => new { Month = g.Key, Count = g.Count(), Participants = g.SelectMany(e => e.Participants).Sum(p => (int?)p.NumberOfPeople) ?? 0 })
            .ToListAsync(ct);

        var rows = Enumerable.Range(1, 12).Select(m =>
        {
            var b = bookings.FirstOrDefault(x => x.Month == m);
            var e = events.FirstOrDefault(x => x.Month == m);
            return new MonthlyTourismRow(m, CultureInfo.InvariantCulture.DateTimeFormat.GetMonthName(m),
                visitors.FirstOrDefault(x => x.Month == m)?.Count ?? 0,
                b?.Count ?? 0, b?.Guests ?? 0, b?.Nights ?? 0, b?.Revenue ?? 0,
                inquiries.FirstOrDefault(x => x.Month == m)?.Count ?? 0,
                complaints.FirstOrDefault(x => x.Month == m)?.Count ?? 0,
                e?.Count ?? 0, e?.Participants ?? 0);
        }).ToList();
        return new MonthlyTourismReport(year, rows);
    }

    public async Task<IReadOnlyList<DestinationPopularityRow>> DestinationPopularityAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve(90);
        var views = await db.VisitorLogs
            .Where(v => v.PageType == "destination" && v.EntityId != null && v.TimestampUtc >= Start(from) && v.TimestampUtc < EndExclusive(to))
            .GroupBy(v => v.EntityId!.Value).Select(g => new { Id = g.Key, Count = g.Count() }).ToListAsync(ct);
        var inquiries = await db.Inquiries.Where(i => i.DestinationId != null && i.CreatedAt >= Start(from) && i.CreatedAt < EndExclusive(to))
            .GroupBy(i => i.DestinationId!.Value).Select(g => new { Id = g.Key, Count = g.Count() }).ToListAsync(ct);
        var destinations = await db.Destinations.AsNoTracking().Where(d => d.Status == ContentStatus.Published)
            .Select(d => new { d.Id, d.NameEnglish, d.Category, d.ViewCount }).ToListAsync(ct);

        return destinations.Select(d => new DestinationPopularityRow(d.Id, d.NameEnglish, d.Category.ToString(),
                views.FirstOrDefault(v => v.Id == d.Id)?.Count ?? 0, d.ViewCount, inquiries.FirstOrDefault(i => i.Id == d.Id)?.Count ?? 0))
            .OrderByDescending(x => x.ViewsInPeriod).ThenByDescending(x => x.TotalViews).ToList();
    }

    /// <summary>Occupancy = booked room-nights ÷ available room-nights in the period.</summary>
    public async Task<IReadOnlyList<OccupancyRow>> HomestayOccupancyAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var toExclusive = to.AddDays(1);
        var days = toExclusive.DayNumber - from.DayNumber;

        var homestays = db.Homestays.AsNoTracking().Where(h => h.Status == HomestayStatus.Approved);
        if (!currentUser.HasPermission(Permissions.ViewReports))
        {
            var uid = currentUser.UserId;
            homestays = homestays.Where(h => h.OwnerUserId == uid);
        }
        var list = await homestays.Select(h => new { h.Id, h.PropertyName, Rooms = h.Rooms.Count(x => x.Status == RoomStatus.Available) }).ToListAsync(ct);
        var ids = list.Select(h => h.Id).ToList();

        var bookings = await db.Bookings.AsNoTracking()
            .Where(b => ids.Contains(b.HomestayId) && RevenueStatuses.Contains(b.BookingStatus) && b.CheckIn < toExclusive && b.CheckOut > from)
            .Select(b => new { b.HomestayId, b.CheckIn, b.CheckOut, b.PricePerNight }).ToListAsync(ct);

        return list.Select(h =>
        {
            var hb = bookings.Where(b => b.HomestayId == h.Id).ToList();
            var bookedNights = 0;
            decimal revenue = 0;
            foreach (var b in hb)
            {
                var s = b.CheckIn > from ? b.CheckIn : from;
                var e = b.CheckOut < toExclusive ? b.CheckOut : toExclusive;
                var n = Math.Max(0, e.DayNumber - s.DayNumber);
                bookedNights += n;
                revenue += n * b.PricePerNight;
            }
            var available = h.Rooms * days;
            var pct = available == 0 ? 0 : Math.Round(bookedNights * 100m / available, 2);
            return new OccupancyRow(h.Id, h.PropertyName, h.Rooms, available, bookedNights, pct, revenue);
        }).OrderByDescending(x => x.OccupancyPercent).ToList();
    }

    public async Task<IReadOnlyList<UserActivityRow>> UserActivityAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var s = Start(from);
        var e = EndExclusive(to);
        var logins = await db.LoginHistories.Where(l => l.TimestampUtc >= s && l.TimestampUtc < e && l.UserId != null)
            .GroupBy(l => l.UserId!.Value)
            .Select(g => new { UserId = g.Key, Ok = g.Count(l => l.Success), Failed = g.Count(l => !l.Success), Last = g.Max(l => l.TimestampUtc) })
            .ToListAsync(ct);
        var actions = await db.AuditLogs.Where(a => a.TimestampUtc >= s && a.TimestampUtc < e && a.UserId != null)
            .GroupBy(a => a.UserId!.Value).Select(g => new { UserId = g.Key, Count = g.Count(), Last = g.Max(a => a.TimestampUtc) })
            .ToListAsync(ct);
        var userIds = logins.Select(l => l.UserId).Union(actions.Select(a => a.UserId)).ToList();
        var users = await db.Users.IgnoreQueryFilters().AsNoTracking().Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Username, Role = u.Role.DisplayName }).ToListAsync(ct);

        return users.Select(u =>
        {
            var l = logins.FirstOrDefault(x => x.UserId == u.Id);
            var a = actions.FirstOrDefault(x => x.UserId == u.Id);
            DateTime? last = new[] { l?.Last, a?.Last }.Max();
            return new UserActivityRow(u.Id, u.Username, u.Role, l?.Ok ?? 0, l?.Failed ?? 0, a?.Count ?? 0, last);
        }).OrderByDescending(x => x.Actions + x.Logins).ToList();
    }

    public async Task<InquiryReport> InquiryReportAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var q = db.Inquiries.AsNoTracking().Where(i => i.CreatedAt >= Start(from) && i.CreatedAt < EndExclusive(to));
        var byStatus = await q.GroupBy(i => i.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var responseTimes = await q.Where(i => i.RepliedAt != null).Select(i => new { i.CreatedAt, i.RepliedAt }).ToListAsync(ct);
        var byHomestay = await q.Where(i => i.Homestay != null).GroupBy(i => i.Homestay!.PropertyName).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byDestination = await q.Where(i => i.Destination != null).GroupBy(i => i.Destination!.NameEnglish).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byCountry = await q.GroupBy(i => i.Country ?? "Unspecified").Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);

        return new InquiryReport(from, to, await q.CountAsync(ct),
            byStatus.Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            responseTimes.Count == 0 ? null : Math.Round(responseTimes.Average(x => (x.RepliedAt!.Value - x.CreatedAt).TotalHours), 1),
            byHomestay.OrderByDescending(x => x.Count).Select(x => new LabelValue(x.Key, x.Count)).ToList(),
            byDestination.OrderByDescending(x => x.Count).Select(x => new LabelValue(x.Key, x.Count)).ToList(),
            byCountry.OrderByDescending(x => x.Count).Select(x => new LabelValue(x.Key, x.Count)).ToList());
    }

    public async Task<IReadOnlyList<EventParticipationRow>> EventParticipationAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve(365);
        var rows = await db.Events.AsNoTracking()
            .Where(e => e.StartDate >= Start(from) && e.StartDate < EndExclusive(to))
            .OrderByDescending(e => e.StartDate)
            .Select(e => new
            {
                e.Id, e.EventName, e.EventType, e.StartDate, e.MaxParticipants,
                Registrations = e.Participants.Count(),
                Participants = e.Participants.Sum(p => (int?)p.NumberOfPeople) ?? 0
            }).ToListAsync(ct);
        return rows.Select(e => new EventParticipationRow(e.Id, e.EventName, e.EventType.ToString(), e.StartDate, e.Registrations, e.Participants, e.MaxParticipants)).ToList();
    }

    public async Task<ComplaintReport> ComplaintReportAsync(ReportRange r, CancellationToken ct = default)
    {
        var (from, to) = r.Resolve();
        var q = db.Complaints.AsNoTracking().Where(c => c.CreatedAt >= Start(from) && c.CreatedAt < EndExclusive(to));
        var byStatus = await q.GroupBy(c => c.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byCategory = await q.GroupBy(c => c.Category).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var byDept = await q.Where(c => c.AssignedDepartment != null).GroupBy(c => c.AssignedDepartment!.Value).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        var resolved = await q.Where(c => c.ResolvedAt != null).Select(c => new { c.CreatedAt, c.ResolvedAt }).ToListAsync(ct);
        var feedback = await q.Where(c => c.FeedbackRating != null).AverageAsync(c => (double?)c.FeedbackRating, ct);

        return new ComplaintReport(from, to, await q.CountAsync(ct),
            byStatus.Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            byCategory.Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            byDept.Select(x => new LabelValue(x.Key.ToString(), x.Count)).ToList(),
            resolved.Count == 0 ? null : Math.Round(resolved.Average(x => (x.ResolvedAt!.Value - x.CreatedAt).TotalHours), 1),
            feedback.HasValue ? Math.Round(feedback.Value, 2) : null);
    }

    // ---------------- helpers ----------------

    private IQueryable<Booking> ScopeBookings(IQueryable<Booking> q)
    {
        if (currentUser.HasPermission(Permissions.ViewReports)) return q;
        var uid = currentUser.UserId;
        return q.Where(b => b.Homestay.OwnerUserId == uid);
    }

    private static async Task<IReadOnlyList<SeriesPoint>> BookingsPerMonthAsync(IQueryable<Booking> bookings, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var start = new DateTime(now.Year, now.Month, 1).AddMonths(-11);
        var data = await bookings.Where(b => b.CreatedAt >= start)
            .GroupBy(b => new { b.CreatedAt.Year, b.CreatedAt.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Count = g.Count() }).ToListAsync(ct);
        return Enumerable.Range(0, 12).Select(i =>
        {
            var m = start.AddMonths(i);
            return new SeriesPoint(m.ToString("yyyy-MM"), data.FirstOrDefault(x => x.Year == m.Year && x.Month == m.Month)?.Count ?? 0);
        }).ToList();
    }

    private async Task<IReadOnlyList<SeriesPoint>> VisitorsPerDayAsync(int days, CancellationToken ct)
    {
        var start = DateTime.UtcNow.Date.AddDays(-days + 1);
        var data = await db.VisitorLogs.Where(v => v.TimestampUtc >= start)
            .GroupBy(v => v.TimestampUtc.Date)
            .Select(g => new { Date = g.Key, Count = g.Select(v => v.VisitorId ?? v.IpAddress).Distinct().Count() }).ToListAsync(ct);
        return Enumerable.Range(0, days).Select(i =>
        {
            var d = start.AddDays(i);
            return new SeriesPoint(d.ToString("yyyy-MM-dd"), data.FirstOrDefault(x => x.Date == d)?.Count ?? 0);
        }).ToList();
    }

    private async Task<IReadOnlyList<CalendarEntry>> BuildCalendarAsync(IQueryable<Booking> bookings, DateOnly today, CancellationToken ct, bool includeEvents = true)
    {
        var horizon = today.AddDays(30);
        var checkIns = await bookings.Where(b => b.BookingStatus == BookingStatus.Confirmed && b.CheckIn >= today && b.CheckIn <= horizon)
            .Select(b => new { b.Id, b.CheckIn, b.GuestName, b.Homestay.PropertyName }).ToListAsync(ct);
        var checkOuts = await bookings.Where(b => b.BookingStatus == BookingStatus.CheckedIn && b.CheckOut >= today && b.CheckOut <= horizon)
            .Select(b => new { b.Id, b.CheckOut, b.GuestName, b.Homestay.PropertyName }).ToListAsync(ct);

        var entries = checkIns.Select(b => new CalendarEntry(b.CheckIn, "check-in", $"{b.GuestName} @ {b.PropertyName}", b.Id))
            .Concat(checkOuts.Select(b => new CalendarEntry(b.CheckOut, "check-out", $"{b.GuestName} @ {b.PropertyName}", b.Id)))
            .ToList();

        if (includeEvents)
        {
            var s = today.ToDateTime(TimeOnly.MinValue);
            var e = horizon.ToDateTime(TimeOnly.MinValue);
            var events = await db.Events.AsNoTracking()
                .Where(x => x.Status == ContentStatus.Published && x.StartDate >= s && x.StartDate <= e)
                .Select(x => new { x.Id, x.StartDate, x.EventName, x.EventType }).ToListAsync(ct);
            entries.AddRange(events.Select(x => new CalendarEntry(DateOnly.FromDateTime(x.StartDate), x.EventType.ToString().ToLowerInvariant(), x.EventName, x.Id)));
        }
        return entries.OrderBy(x => x.Date).ToList();
    }
}
