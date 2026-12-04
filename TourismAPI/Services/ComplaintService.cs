using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Files;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IComplaintService
{
    Task<ComplaintSubmittedResponse> SubmitAsync(ComplaintRequest req, CancellationToken ct = default);
    Task<ComplaintDto> TrackAsync(string trackingNumber, string phone, CancellationToken ct = default);
    Task FeedbackAsync(ComplaintFeedbackRequest req, CancellationToken ct = default);
    Task<PagedResult<ComplaintDto>> ListMineAsync(PageQuery q, CancellationToken ct = default);

    Task<PagedResult<ComplaintDto>> ListAsync(ComplaintQuery q, CancellationToken ct = default);
    Task<ComplaintDto> GetAsync(int id, CancellationToken ct = default);
    Task<ComplaintDto> ReviewAsync(int id, ComplaintReviewRequest req, CancellationToken ct = default);
    Task<ComplaintDto> AssignAsync(int id, ComplaintAssignRequest req, CancellationToken ct = default);
    Task<ComplaintDto> AddProgressAsync(int id, ComplaintProgressRequest req, CancellationToken ct = default);
    Task<ComplaintDto> ResolveAsync(int id, ComplaintResolveRequest req, CancellationToken ct = default);
    Task<ComplaintDto> CloseAsync(int id, ComplaintCloseRequest req, CancellationToken ct = default);
    Task<(string Path, string FileName)> GetAttachmentAsync(int id, CancellationToken ct = default);
}

/// <summary>
/// Complaint Management Workflow (Chapter 11):
/// Submit → Review (validate &amp; categorise) → Assign to department → Resolve → Close → Citizen feedback.
/// </summary>
public class ComplaintService(
    TourismDbContext db,
    ICurrentUser currentUser,
    IFileStorageService files,
    INotificationService notifications,
    IEmailQueue email,
    ILogger<ComplaintService> logger) : IComplaintService
{
    public async Task<ComplaintSubmittedResponse> SubmitAsync(ComplaintRequest r, CancellationToken ct = default)
    {
        string? attachment = null;
        if (r.Attachment is { Length: > 0 })
        {
            var ext = Path.GetExtension(r.Attachment.FileName).ToLowerInvariant();
            var category = ext is ".pdf" or ".doc" or ".docx" ? FileCategory.Document : FileCategory.Image;
            attachment = (await files.SaveAsync(r.Attachment, category, "complaints", ct: ct, isPrivate: true)).Url;
        }

        var c = new Complaint
        {
            TrackingNumber = Codes.WithDate("CMP"),
            CitizenUserId = currentUser.UserId,
            CitizenName = r.CitizenName.Trim(),
            Email = r.Email?.Trim().ToLowerInvariant(),
            Phone = r.Phone.Trim(),
            Address = r.Address,
            Title = r.Title.Trim(),
            Description = r.Description.Trim(),
            Category = r.Category,
            Latitude = r.Latitude,
            Longitude = r.Longitude,
            AttachmentPath = attachment,
            Status = ComplaintStatus.Submitted
        };
        c.Updates.Add(new ComplaintUpdate { Status = ComplaintStatus.Submitted, Remarks = "Complaint submitted.", UpdatedByName = c.CitizenName });
        db.Complaints.Add(c);
        await notifications.NotifyPermissionHoldersAsync(Permissions.ManageComplaints, "New complaint",
            $"{c.TrackingNumber}: {c.Title}", NotificationType.Complaint, "/admin/complaints", ct);
        await db.SaveChangesAsync(ct);
        // Citizen name, phone and description are personal data and are intentionally not logged
        logger.LogInformation("Complaint {TrackingNumber} submitted (category {Category}, attachment: {HasAttachment}, user {UserId})",
            c.TrackingNumber, c.Category, attachment != null, currentUser.UserId);

        email.Enqueue(c.Email, $"Complaint registered – {c.TrackingNumber}", EmailTemplates.ComplaintStatus(c));
        return new ComplaintSubmittedResponse(c.TrackingNumber, c.Status,
            "Your complaint has been registered. Use the tracking number and your phone number to follow its progress.");
    }

    public async Task<ComplaintDto> TrackAsync(string trackingNumber, string phone, CancellationToken ct = default)
    {
        var c = await LoadAsync(x => x.TrackingNumber == trackingNumber.Trim() && x.Phone == phone.Trim(), ct);
        if (c == null)
        {
            // Repeated misses from one IP can indicate someone guessing tracking numbers / phone numbers
            logger.LogWarning("Complaint tracking failed for {TrackingNumber} from {Ip}", trackingNumber.Trim(), currentUser.IpAddress);
            throw new NotFoundException("Complaint", trackingNumber);
        }
        return ToDto(c, publicView: true);
    }

    /// <summary>Citizen rates the resolution after closure (step f).</summary>
    public async Task FeedbackAsync(ComplaintFeedbackRequest r, CancellationToken ct = default)
    {
        var c = await db.Complaints.FirstOrDefaultAsync(x => x.TrackingNumber == r.TrackingNumber.Trim() && x.Phone == r.Phone.Trim(), ct);
        if (c == null)
        {
            logger.LogWarning("Complaint feedback failed for {TrackingNumber} from {Ip}", r.TrackingNumber.Trim(), currentUser.IpAddress);
            throw new NotFoundException("Complaint", r.TrackingNumber);
        }
        if (c.Status is not (ComplaintStatus.Closed or ComplaintStatus.Resolved))
            throw new AppException("Feedback can be given once the complaint is resolved or closed.");
        if (c.FeedbackRating.HasValue) throw new ConflictException("Feedback has already been submitted.");
        c.FeedbackRating = r.Rating;
        c.FeedbackComment = r.Comment;
        c.FeedbackAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Feedback received for complaint {TrackingNumber}: rating {Rating}", c.TrackingNumber, r.Rating);
    }

    public async Task<PagedResult<ComplaintDto>> ListMineAsync(PageQuery q, CancellationToken ct = default)
    {
        var uid = currentUser.UserId ?? throw new AppException("Not authenticated.", 401);
        var page = await Includes(db.Complaints.AsNoTracking()).Where(c => c.CitizenUserId == uid)
            .OrderByDescending(c => c.CreatedAt).ToPagedAsync(q, ct);
        return Map(page, publicView: true);
    }

    public async Task<PagedResult<ComplaintDto>> ListAsync(ComplaintQuery q, CancellationToken ct = default)
    {
        var query = Includes(db.Complaints.AsNoTracking());
        if (q.Status.HasValue) query = query.Where(c => c.Status == q.Status);
        if (q.Category.HasValue) query = query.Where(c => c.Category == q.Category);
        if (q.Priority.HasValue) query = query.Where(c => c.Priority == q.Priority);
        if (q.Department.HasValue) query = query.Where(c => c.AssignedDepartment == q.Department);
        if (q.AssignedToUserId.HasValue) query = query.Where(c => c.AssignedToUserId == q.AssignedToUserId);
        if (q.From.HasValue) query = query.Where(c => c.CreatedAt >= q.From);
        if (q.To.HasValue) query = query.Where(c => c.CreatedAt < q.To.Value.AddDays(1));
        if (!string.IsNullOrWhiteSpace(q.Search))
            query = query.Where(c => c.TrackingNumber.Contains(q.Search) || c.Title.Contains(q.Search) || c.CitizenName.Contains(q.Search) || c.Phone.Contains(q.Search));
        var page = await query.OrderByDescending(c => c.Priority).ThenByDescending(c => c.CreatedAt).ToPagedAsync(q, ct);
        return Map(page, publicView: false);
    }

    public async Task<ComplaintDto> GetAsync(int id, CancellationToken ct = default) =>
        ToDto(await LoadAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Complaint", id), publicView: false);

    /// <summary>Step b – review: verify authenticity/completeness and classify severity &amp; category.</summary>
    public async Task<ComplaintDto> ReviewAsync(int id, ComplaintReviewRequest r, CancellationToken ct = default)
    {
        var c = await LoadTrackedAsync(id, ct);
        if (c.Status is not (ComplaintStatus.Submitted or ComplaintStatus.ReturnedForClarification or ComplaintStatus.UnderReview))
            throw new AppException($"Complaint in status '{c.Status}' cannot be reviewed.");
        if (r.Decision is not (ComplaintStatus.UnderReview or ComplaintStatus.Rejected or ComplaintStatus.ReturnedForClarification))
            throw new ValidationException(nameof(r.Decision), "Decision must be UnderReview (accepted), Rejected or ReturnedForClarification.");
        if (r.Decision != ComplaintStatus.UnderReview && string.IsNullOrWhiteSpace(r.Remarks))
            throw new ValidationException(nameof(r.Remarks), "Remarks are required when rejecting or returning a complaint.");

        if (r.Priority.HasValue) c.Priority = r.Priority.Value;
        if (r.Category.HasValue) c.Category = r.Category.Value;
        c.ReviewedBy = currentUser.UserId;
        c.ReviewedAt = DateTime.UtcNow;
        c.ReviewRemarks = r.Remarks;
        Transition(c, r.Decision, r.Remarks ?? "Complaint verified and accepted for action.");
        await SaveAndNotifyCitizenAsync(c, ct);
        return ToDto(c, false);
    }

    /// <summary>Step c – assign to the responsible department / officer.</summary>
    public async Task<ComplaintDto> AssignAsync(int id, ComplaintAssignRequest r, CancellationToken ct = default)
    {
        var c = await LoadTrackedAsync(id, ct);
        if (c.Status is not (ComplaintStatus.UnderReview or ComplaintStatus.Assigned or ComplaintStatus.InProgress))
            throw new AppException("The complaint must be reviewed and accepted before it can be assigned.");
        if (r.AssignedToUserId is int uid)
        {
            var officer = await db.Users.FirstOrDefaultAsync(u => u.Id == uid && u.IsActive, ct)
                          ?? throw new ValidationException(nameof(r.AssignedToUserId), "Officer not found.");
            notifications.Notify(officer.Id, "Complaint assigned to you", $"{c.TrackingNumber}: {c.Title}", NotificationType.Complaint, $"/admin/complaints/{c.Id}");
        }
        c.AssignedDepartment = r.Department;
        c.AssignedToUserId = r.AssignedToUserId;
        c.AssignedAt = DateTime.UtcNow;
        Transition(c, ComplaintStatus.Assigned, r.Remarks ?? $"Assigned to {r.Department} department.");
        await SaveAndNotifyCitizenAsync(c, ct);
        logger.LogInformation("Complaint {TrackingNumber} assigned to department {Department}, officer {OfficerId}",
            c.TrackingNumber, r.Department, r.AssignedToUserId);
        return ToDto(c, false);
    }

    /// <summary>Step d – record progress (field inspection, corrective maintenance, administrative action…).</summary>
    public async Task<ComplaintDto> AddProgressAsync(int id, ComplaintProgressRequest r, CancellationToken ct = default)
    {
        var c = await LoadTrackedAsync(id, ct);
        if (c.Status is not (ComplaintStatus.Assigned or ComplaintStatus.InProgress))
            throw new AppException("Progress can only be recorded for assigned complaints.");
        c.Status = ComplaintStatus.InProgress;
        c.Updates.Add(new ComplaintUpdate
        {
            Status = ComplaintStatus.InProgress,
            Remarks = r.Remarks,
            IsPublic = r.IsPublic,
            UpdatedBy = currentUser.UserId,
            UpdatedByName = currentUser.Username
        });
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Progress recorded on complaint {TrackingNumber} by user {UserId} (public: {IsPublic})",
            c.TrackingNumber, currentUser.UserId, r.IsPublic);
        return ToDto(c, false);
    }

    public async Task<ComplaintDto> ResolveAsync(int id, ComplaintResolveRequest r, CancellationToken ct = default)
    {
        var c = await LoadTrackedAsync(id, ct);
        if (c.Status is not (ComplaintStatus.Assigned or ComplaintStatus.InProgress))
            throw new AppException("Only assigned or in-progress complaints can be resolved.");
        c.ResolutionDetails = r.ResolutionDetails;
        c.ResolvedAt = DateTime.UtcNow;
        Transition(c, ComplaintStatus.Resolved, r.ResolutionDetails);
        await SaveAndNotifyCitizenAsync(c, ct);
        return ToDto(c, false);
    }

    /// <summary>Step e – municipality officer closes the complaint.</summary>
    public async Task<ComplaintDto> CloseAsync(int id, ComplaintCloseRequest r, CancellationToken ct = default)
    {
        var c = await LoadTrackedAsync(id, ct);
        if (c.Status is not (ComplaintStatus.Resolved or ComplaintStatus.Rejected))
            throw new AppException("Only resolved or rejected complaints can be closed.");
        c.ClosedAt = DateTime.UtcNow;
        c.ClosedBy = currentUser.UserId;
        Transition(c, ComplaintStatus.Closed, r.Remarks ?? "Complaint closed.");
        await SaveAndNotifyCitizenAsync(c, ct);
        return ToDto(c, false);
    }

    public async Task<(string Path, string FileName)> GetAttachmentAsync(int id, CancellationToken ct = default)
    {
        var c = await db.Complaints.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Complaint", id);
        var path = files.GetPhysicalPath(c.AttachmentPath ?? "");
        if (path == null || !File.Exists(path))
        {
            logger.LogWarning("Attachment file missing for complaint {TrackingNumber} (id {ComplaintId})", c.TrackingNumber, id);
            throw new NotFoundException("Attachment", id);
        }
        logger.LogInformation("Complaint {TrackingNumber} attachment downloaded by user {UserId}", c.TrackingNumber, currentUser.UserId);
        return (path, $"{c.TrackingNumber}{Path.GetExtension(path)}");
    }

    // ------------------------------------------------------------------

    private void Transition(Complaint c, ComplaintStatus status, string? remarks)
    {
        c.Status = status;
        c.Updates.Add(new ComplaintUpdate
        {
            Status = status,
            Remarks = remarks,
            UpdatedBy = currentUser.UserId,
            UpdatedByName = currentUser.Username
        });
    }

    private async Task SaveAndNotifyCitizenAsync(Complaint c, CancellationToken ct)
    {
        if (c.CitizenUserId is int citizenId)
            notifications.Notify(citizenId, $"Complaint {c.TrackingNumber}: {c.Status}", c.Title, NotificationType.Complaint, $"/complaints/{c.TrackingNumber}");
        await db.SaveChangesAsync(ct);
        // Central status-change log: covers review, assign, resolve and close
        logger.LogInformation("Complaint {TrackingNumber} is now {Status} (updated by user {UserId})",
            c.TrackingNumber, c.Status, currentUser.UserId);
        email.Enqueue(c.Email, $"Complaint {c.TrackingNumber}: {c.Status}", EmailTemplates.ComplaintStatus(c));
    }

    private static IQueryable<Complaint> Includes(IQueryable<Complaint> q) =>
        q.Include(c => c.Updates).Include(c => c.AssignedToUser).AsSplitQuery();

    private Task<Complaint?> LoadAsync(System.Linq.Expressions.Expression<Func<Complaint, bool>> predicate, CancellationToken ct) =>
        Includes(db.Complaints.AsNoTracking()).FirstOrDefaultAsync(predicate, ct);

    private async Task<Complaint> LoadTrackedAsync(int id, CancellationToken ct) =>
        await Includes(db.Complaints).FirstOrDefaultAsync(c => c.Id == id, ct) ?? throw new NotFoundException("Complaint", id);

    private static PagedResult<ComplaintDto> Map(PagedResult<Complaint> page, bool publicView) => new()
    {
        Items = page.Items.Select(c => ToDto(c, publicView)).ToList(),
        Page = page.Page,
        PageSize = page.PageSize,
        TotalCount = page.TotalCount
    };

    private static ComplaintDto ToDto(Complaint c, bool publicView) => new(
        c.Id, c.TrackingNumber, c.CitizenName, c.Email, c.Phone, c.Address, c.Title, c.Description, c.Category, c.Priority,
        c.AttachmentPath != null, c.Latitude, c.Longitude, c.Status, c.ReviewRemarks, c.AssignedDepartment,
        publicView ? null : c.AssignedToUserId, publicView ? null : c.AssignedToUser?.FullName, c.AssignedAt,
        c.ResolutionDetails, c.ResolvedAt, c.ClosedAt, c.FeedbackRating, c.FeedbackComment, c.CreatedAt,
        c.Updates.Where(u => !publicView || u.IsPublic).OrderBy(u => u.TimestampUtc)
            .Select(u => new ComplaintUpdateDto(u.Status, u.Remarks, publicView ? null : u.UpdatedByName, u.TimestampUtc)).ToList());
}