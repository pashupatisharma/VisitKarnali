namespace TourismAPI.Domain.Entities;

public class Inquiry : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Country { get; set; }
    public string Subject { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public int? HomestayId { get; set; }
    public Homestay? Homestay { get; set; }
    public int? DestinationId { get; set; }
    public TourismDestination? Destination { get; set; }
    public int? PackageId { get; set; }
    public InquiryStatus Status { get; set; } = InquiryStatus.New;
    public string? Reply { get; set; }
    public int? RepliedBy { get; set; }
    public DateTime? RepliedAt { get; set; }
}

public class Complaint : AuditableEntity
{
    public string TrackingNumber { get; set; } = string.Empty;
    public int? CitizenUserId { get; set; }
    public string CitizenName { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string? Address { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public ComplaintCategory Category { get; set; }
    public ComplaintPriority Priority { get; set; } = ComplaintPriority.Medium;
    public string? AttachmentPath { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    public ComplaintStatus Status { get; set; } = ComplaintStatus.Submitted;
    public int? ReviewedBy { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewRemarks { get; set; }

    public Department? AssignedDepartment { get; set; }
    public int? AssignedToUserId { get; set; }
    public User? AssignedToUser { get; set; }
    public DateTime? AssignedAt { get; set; }

    public string? ResolutionDetails { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public DateTime? ClosedAt { get; set; }
    public int? ClosedBy { get; set; }

    public int? FeedbackRating { get; set; }
    public string? FeedbackComment { get; set; }
    public DateTime? FeedbackAt { get; set; }

    public ICollection<ComplaintUpdate> Updates { get; set; } = new List<ComplaintUpdate>();
}

/// <summary>Progress log entry for a complaint.</summary>
public class ComplaintUpdate
{
    public long Id { get; set; }
    public int ComplaintId { get; set; }
    public Complaint Complaint { get; set; } = null!;
    public ComplaintStatus Status { get; set; }
    public string? Remarks { get; set; }
    public bool IsPublic { get; set; } = true;
    public int? UpdatedBy { get; set; }
    public string? UpdatedByName { get; set; }
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
}

public class Notification
{
    public long Id { get; set; }
    public int UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public NotificationType Type { get; set; }
    public string? Link { get; set; }
    public bool IsRead { get; set; }
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
}

public class EmailLog
{
    public long Id { get; set; }
    public string To { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public bool Sent { get; set; }
    public string? Error { get; set; }
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Visitor tracking for Visitor Statistics / Destination Popularity reports.</summary>
public class VisitorLog
{
    public long Id { get; set; }
    public string Path { get; set; } = string.Empty;
    public string? PageType { get; set; }
    public int? EntityId { get; set; }
    public string? VisitorId { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public string? Referrer { get; set; }
    public DateTime TimestampUtc { get; set; } = DateTime.UtcNow;
}

public class SiteSetting
{
    public int Id { get; set; }
    public string Key { get; set; } = string.Empty;
    public string? Value { get; set; }
    public string Group { get; set; } = "General";
    public bool IsPublic { get; set; }
}
