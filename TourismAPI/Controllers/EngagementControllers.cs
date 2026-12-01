using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.StaticFiles;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>Inquiry Management (Module 4).</summary>
[Route("api/inquiry")]
public class InquiryController(IInquiryService inquiries) : ApiControllerBase
{
    [HttpPost]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<IActionResult> Submit(InquiryRequest req, CancellationToken ct)
    {
        var id = await inquiries.SubmitAsync(req, ct);
        return Accepted(new { id, message = "Thank you. Your inquiry has been received." });
    }

    [HttpGet]
    [Authorize]
    public async Task<ActionResult<PagedResult<InquiryDto>>> List([FromQuery] InquiryQuery q, CancellationToken ct) => Ok(await inquiries.ListAsync(q, ct));

    [HttpGet("{id:int}")]
    [Authorize]
    public async Task<ActionResult<InquiryDto>> Get(int id, CancellationToken ct) => Ok(await inquiries.GetAsync(id, ct));

    /// <summary>Reply – the response is e-mailed to the tourist.</summary>
    [HttpPost("{id:int}/reply")]
    [Authorize]
    public async Task<ActionResult<InquiryDto>> Reply(int id, InquiryReplyRequest req, CancellationToken ct) => Ok(await inquiries.ReplyAsync(id, req, ct));

    [HttpPost("{id:int}/close")]
    [Authorize]
    public async Task<IActionResult> Close(int id, CancellationToken ct)
    {
        await inquiries.CloseAsync(id, ct);
        return NoContent();
    }
}

/// <summary>Complaint Management Workflow.</summary>
[Route("api/complaint")]
public class ComplaintController(IComplaintService complaints) : ApiControllerBase
{
    // ---------- Citizen ----------

    /// <summary>Submit a complaint (multipart/form-data; optional Attachment). Returns a tracking number.</summary>
    [HttpPost]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<ActionResult<ComplaintSubmittedResponse>> Submit([FromForm] ComplaintRequest req, CancellationToken ct) =>
        Ok(await complaints.SubmitAsync(req, ct));

    /// <summary>Track status with tracking number + phone number.</summary>
    [HttpPost("track")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<ActionResult<ComplaintDto>> Track(ComplaintTrackRequest req, CancellationToken ct) =>
        Ok(await complaints.TrackAsync(req.TrackingNumber, req.Phone, ct));

    /// <summary>Rate the resolution (1–5) after the complaint is resolved/closed.</summary>
    [HttpPost("feedback")]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<IActionResult> Feedback(ComplaintFeedbackRequest req, CancellationToken ct)
    {
        await complaints.FeedbackAsync(req, ct);
        return NoContent();
    }

    [HttpGet("my")]
    [Authorize]
    public async Task<ActionResult<PagedResult<ComplaintDto>>> My([FromQuery] PageQuery q, CancellationToken ct) => Ok(await complaints.ListMineAsync(q, ct));

    // ---------- Municipality officers ----------

    [HttpGet]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<PagedResult<ComplaintDto>>> List([FromQuery] ComplaintQuery q, CancellationToken ct) => Ok(await complaints.ListAsync(q, ct));

    [HttpGet("{id:int}")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Get(int id, CancellationToken ct) => Ok(await complaints.GetAsync(id, ct));

    [HttpGet("{id:int}/attachment")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<IActionResult> Attachment(int id, CancellationToken ct)
    {
        var (path, name) = await complaints.GetAttachmentAsync(id, ct);
        new FileExtensionContentTypeProvider().TryGetContentType(path, out var type);
        return PhysicalFile(path, type ?? "application/octet-stream", name);
    }

    /// <summary>Review: Decision = UnderReview (accept), Rejected, or ReturnedForClarification.</summary>
    [HttpPost("{id:int}/review")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Review(int id, ComplaintReviewRequest req, CancellationToken ct) => Ok(await complaints.ReviewAsync(id, req, ct));

    [HttpPost("{id:int}/assign")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Assign(int id, ComplaintAssignRequest req, CancellationToken ct) => Ok(await complaints.AssignAsync(id, req, ct));

    [HttpPost("{id:int}/progress")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Progress(int id, ComplaintProgressRequest req, CancellationToken ct) => Ok(await complaints.AddProgressAsync(id, req, ct));

    [HttpPost("{id:int}/resolve")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Resolve(int id, ComplaintResolveRequest req, CancellationToken ct) => Ok(await complaints.ResolveAsync(id, req, ct));

    [HttpPost("{id:int}/close")]
    [HasPermission(Permissions.ManageComplaints)]
    public async Task<ActionResult<ComplaintDto>> Close(int id, ComplaintCloseRequest req, CancellationToken ct) => Ok(await complaints.CloseAsync(id, req, ct));
}

/// <summary>Dashboards, reports (Module 10) and visitor analytics.</summary>
[Route("api")]
public class DashboardController(IReportService reports) : ApiControllerBase
{
    /// <summary>Administrative dashboard: totals, pending work, recent bookings/complaints, charts, calendar.</summary>
    [HttpGet("dashboard")]
    [Authorize(Roles = Roles.Staff)]
    public async Task<ActionResult<DashboardSummary>> Dashboard(CancellationToken ct) => Ok(await reports.GetDashboardAsync(ct));

    [HttpGet("dashboard/owner")]
    [Authorize(Roles = Roles.HomestayOwner)]
    public async Task<ActionResult<OwnerDashboard>> OwnerDashboard(CancellationToken ct) => Ok(await reports.GetOwnerDashboardAsync(ct));

    /// <summary>Page-view tracking beacon for visitor statistics (called by the Angular router).</summary>
    [HttpPost("analytics/track")]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<IActionResult> Track(TrackVisitRequest req, CancellationToken ct)
    {
        await reports.TrackVisitAsync(req, ct);
        return NoContent();
    }

    [HttpGet("reports/visitors")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> Visitors([FromQuery] ReportRange r, CancellationToken ct)
    {
        var report = await reports.VisitorStatsAsync(r, ct);
        return JsonOrCsv(report, report.Daily, r.Format, "visitor-statistics");
    }

    [HttpGet("reports/bookings")]
    [Authorize(Roles = Roles.Staff + "," + Roles.HomestayOwner)]
    public async Task<IActionResult> Bookings([FromQuery] ReportRange r, CancellationToken ct)
    {
        var report = await reports.BookingReportAsync(r, ct);
        return JsonOrCsv(report, report.ByHomestay, r.Format, "booking-report");
    }

    [HttpGet("reports/monthly-tourism")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> MonthlyTourism([FromQuery] int? year, [FromQuery] string? format, CancellationToken ct)
    {
        var report = await reports.MonthlyTourismAsync(year ?? DateTime.UtcNow.Year, ct);
        return JsonOrCsv(report, report.Months, format, $"monthly-tourism-{report.Year}");
    }

    [HttpGet("reports/destination-popularity")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> DestinationPopularity([FromQuery] ReportRange r, CancellationToken ct)
    {
        var rows = await reports.DestinationPopularityAsync(r, ct);
        return JsonOrCsv(rows, rows, r.Format, "destination-popularity");
    }

    [HttpGet("reports/homestay-occupancy")]
    [Authorize(Roles = Roles.Staff + "," + Roles.HomestayOwner)]
    public async Task<IActionResult> Occupancy([FromQuery] ReportRange r, CancellationToken ct)
    {
        var rows = await reports.HomestayOccupancyAsync(r, ct);
        return JsonOrCsv(rows, rows, r.Format, "homestay-occupancy");
    }

    [HttpGet("reports/user-activity")]
    [HasPermission(Permissions.ViewAuditLogs)]
    public async Task<IActionResult> UserActivity([FromQuery] ReportRange r, CancellationToken ct)
    {
        var rows = await reports.UserActivityAsync(r, ct);
        return JsonOrCsv(rows, rows, r.Format, "user-activity");
    }

    [HttpGet("reports/inquiries")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> Inquiries([FromQuery] ReportRange r, CancellationToken ct)
    {
        var report = await reports.InquiryReportAsync(r, ct);
        return JsonOrCsv(report, report.ByStatus, r.Format, "inquiry-report");
    }

    [HttpGet("reports/event-participation")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> EventParticipation([FromQuery] ReportRange r, CancellationToken ct)
    {
        var rows = await reports.EventParticipationAsync(r, ct);
        return JsonOrCsv(rows, rows, r.Format, "event-participation");
    }

    [HttpGet("reports/complaints")]
    [HasPermission(Permissions.ViewReports)]
    public async Task<IActionResult> Complaints([FromQuery] ReportRange r, CancellationToken ct)
    {
        var report = await reports.ComplaintReportAsync(r, ct);
        return JsonOrCsv(report, report.ByStatus, r.Format, "complaint-report");
    }
}
