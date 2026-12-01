namespace TourismAPI.Domain;

/// <summary>Publishing lifecycle for tourism content (Tourism Information Flow, Chapter 11).</summary>
public enum ContentStatus
{
    Draft = 0,
    PendingApproval = 1,
    Published = 2,
    Rejected = 3,
    Archived = 4
}

public enum DestinationCategory
{
    Religious = 0,
    Historical = 1,
    Cultural = 2,
    Archaeological = 3,
    Natural = 4,
    Adventure = 5,
    Recreational = 6,
    Other = 99
}

/// <summary>Homestay listing lifecycle (Homestay Booking Workflow a–c).</summary>
public enum HomestayStatus
{
    PendingApproval = 0,
    Approved = 1,
    Rejected = 2,
    Suspended = 3
}

public enum RoomStatus
{
    Available = 0,
    Unavailable = 1
}

/// <summary>Booking lifecycle (Homestay Booking Workflow e–i).</summary>
public enum BookingStatus
{
    Pending = 0,
    Confirmed = 1,
    Rejected = 2,
    Cancelled = 3,
    CheckedIn = 4,
    Completed = 5
}

public enum PaymentStatus
{
    Unpaid = 0,
    Paid = 1,
    PartiallyPaid = 2,
    Refunded = 3
}

public enum ReviewStatus
{
    Pending = 0,
    Approved = 1,
    Rejected = 2
}

public enum InquiryStatus
{
    New = 0,
    Replied = 1,
    Closed = 2
}

public enum ComplaintCategory
{
    Tourism = 0,
    Infrastructure = 1,
    Service = 2,
    Homestay = 3,
    Sanitation = 4,
    Safety = 5,
    Other = 99
}

public enum ComplaintPriority
{
    Low = 0,
    Medium = 1,
    High = 2,
    Critical = 3
}

/// <summary>Complaint lifecycle (Complaint Management Workflow a–f).</summary>
public enum ComplaintStatus
{
    Submitted = 0,
    UnderReview = 1,
    ReturnedForClarification = 2,
    Rejected = 3,
    Assigned = 4,
    InProgress = 5,
    Resolved = 6,
    Closed = 7
}

public enum Department
{
    Tourism = 0,
    Infrastructure = 1,
    LocalAdministration = 2,
    HealthAndSanitation = 3,
    Security = 4,
    Other = 99
}

public enum EventType
{
    Event = 0,
    Festival = 1,
    Promotion = 2,
    Exhibition = 3
}

public enum MediaType
{
    Photo = 0,
    Video = 1
}

public enum PostType
{
    News = 0,
    Notice = 1,
    Article = 2,
    Blog = 3,
    Page = 4
}

public enum LocalProductType
{
    Cuisine = 0,
    Handicraft = 1
}

public enum TransportMode
{
    Bus = 0,
    MicroBus = 1,
    Taxi = 2,
    Air = 3,
    Rickshaw = 4,
    Bicycle = 5,
    Other = 99
}

public enum EmergencyCategory
{
    Police = 0,
    TouristPolice = 1,
    Hospital = 2,
    Ambulance = 3,
    FireBrigade = 4,
    Municipality = 5,
    Other = 99
}

public enum NotificationType
{
    Info = 0,
    Booking = 1,
    Homestay = 2,
    Inquiry = 3,
    Complaint = 4,
    Review = 5,
    System = 6
}
