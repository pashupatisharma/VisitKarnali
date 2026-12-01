using System.ComponentModel.DataAnnotations;
using TourismAPI.Common;
using TourismAPI.Domain;

namespace TourismAPI.DTOs;

// ---------- Inquiry ----------
public class InquiryRequest
{
    [Required, MaxLength(150)] public string Name { get; set; } = string.Empty;
    [Required, EmailAddress, MaxLength(256)] public string Email { get; set; } = string.Empty;
    [Phone, MaxLength(20)] public string? Phone { get; set; }
    [MaxLength(64)] public string? Country { get; set; }
    [Required, MaxLength(200)] public string Subject { get; set; } = string.Empty;
    [Required, MaxLength(4000)] public string Message { get; set; } = string.Empty;
    public int? HomestayId { get; set; }
    public int? DestinationId { get; set; }
    public int? PackageId { get; set; }
}

public class InquiryQuery : PageQuery
{
    public InquiryStatus? Status { get; set; }
    public int? HomestayId { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public record InquiryDto(int Id, string Name, string Email, string? Phone, string? Country, string Subject, string Message,
    int? HomestayId, string? HomestayName, int? DestinationId, string? DestinationName, int? PackageId,
    InquiryStatus Status, string? Reply, DateTime? RepliedAt, DateTime CreatedAt);

public record InquiryReplyRequest([Required, MaxLength(4000)] string Reply, bool CloseAfterReply = false);

// ---------- Complaint ----------
public class ComplaintRequest
{
    [Required, MaxLength(150)] public string CitizenName { get; set; } = string.Empty;
    [EmailAddress, MaxLength(256)] public string? Email { get; set; }
    [Required, Phone, MaxLength(20)] public string Phone { get; set; } = string.Empty;
    [MaxLength(300)] public string? Address { get; set; }
    [Required, MaxLength(200)] public string Title { get; set; } = string.Empty;
    [Required, MaxLength(4000)] public string Description { get; set; } = string.Empty;
    public ComplaintCategory Category { get; set; }
    [Range(-90, 90)] public decimal? Latitude { get; set; }
    [Range(-180, 180)] public decimal? Longitude { get; set; }
    /// <summary>Optional image or document.</summary>
    public IFormFile? Attachment { get; set; }
}

public class ComplaintQuery : PageQuery
{
    public ComplaintStatus? Status { get; set; }
    public ComplaintCategory? Category { get; set; }
    public ComplaintPriority? Priority { get; set; }
    public Department? Department { get; set; }
    public int? AssignedToUserId { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public record ComplaintUpdateDto(ComplaintStatus Status, string? Remarks, string? UpdatedByName, DateTime TimestampUtc);

public record ComplaintDto(int Id, string TrackingNumber, string CitizenName, string? Email, string Phone, string? Address,
    string Title, string Description, ComplaintCategory Category, ComplaintPriority Priority, bool HasAttachment,
    decimal? Latitude, decimal? Longitude, ComplaintStatus Status, string? ReviewRemarks, Department? AssignedDepartment,
    int? AssignedToUserId, string? AssignedToName, DateTime? AssignedAt, string? ResolutionDetails, DateTime? ResolvedAt,
    DateTime? ClosedAt, int? FeedbackRating, string? FeedbackComment, DateTime CreatedAt, IReadOnlyList<ComplaintUpdateDto> Timeline);

public record ComplaintSubmittedResponse(string TrackingNumber, ComplaintStatus Status, string Message);

/// <summary>Officer review: validate and categorise (accept → UnderReview, reject, or return for clarification).</summary>
public record ComplaintReviewRequest(
    [Required] ComplaintStatus Decision,
    ComplaintPriority? Priority,
    ComplaintCategory? Category,
    [MaxLength(2000)] string? Remarks);

public record ComplaintAssignRequest([Required] Department Department, int? AssignedToUserId, [MaxLength(2000)] string? Remarks);

public record ComplaintProgressRequest([Required, MaxLength(2000)] string Remarks, bool IsPublic = true);

public record ComplaintResolveRequest([Required, MaxLength(4000)] string ResolutionDetails);

public record ComplaintCloseRequest([MaxLength(2000)] string? Remarks);

public record ComplaintFeedbackRequest(
    [Required, MaxLength(32)] string TrackingNumber,
    [Required, Phone, MaxLength(20)] string Phone,
    [Range(1, 5)] int Rating,
    [MaxLength(2000)] string? Comment);

public record ComplaintTrackRequest([Required, MaxLength(32)] string TrackingNumber, [Required, MaxLength(20)] string Phone);
