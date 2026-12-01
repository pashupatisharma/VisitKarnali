namespace TourismAPI.Domain;

/// <summary>RBAC roles defined in Chapter 14.3 of the specification.</summary>
public static class Roles
{
    public const string SuperAdmin = "SuperAdministrator";
    public const string MunicipalityAdmin = "MunicipalityAdministrator";
    public const string TourismOfficer = "TourismOfficer";
    public const string ContentManager = "ContentManager";
    public const string HomestayOwner = "HomestayOwner";
    public const string DataEntryOperator = "DataEntryOperator";
    public const string Tourist = "Tourist";

    public static readonly string[] All =
    [
        SuperAdmin, MunicipalityAdmin, TourismOfficer, ContentManager,
        HomestayOwner, DataEntryOperator, Tourist
    ];

    // Comma-separated role groups for [Authorize(Roles = ...)]
    public const string Admins = SuperAdmin + "," + MunicipalityAdmin;
    public const string Officers = Admins + "," + TourismOfficer;
    public const string ContentEditors = Officers + "," + ContentManager + "," + DataEntryOperator;
    public const string Staff = ContentEditors;
    public const string ContentApprovers = Officers + "," + ContentManager;
}

/// <summary>Fine-grained permission codes (User Management → Permission Management).</summary>
public static class Permissions
{
    public const string ManageUsers = "users.manage";
    public const string ManageRoles = "roles.manage";
    public const string ManageDestinations = "destinations.manage";
    public const string ApproveContent = "content.approve";
    public const string ManageHomestays = "homestays.manage";
    public const string ApproveHomestays = "homestays.approve";
    public const string ManageBookings = "bookings.manage";
    public const string ManageEvents = "events.manage";
    public const string ManageGallery = "gallery.manage";
    public const string ManageCms = "cms.manage";
    public const string ManageInquiries = "inquiries.manage";
    public const string ManageComplaints = "complaints.manage";
    public const string ModerateReviews = "reviews.moderate";
    public const string ViewReports = "reports.view";
    public const string ManageSettings = "settings.manage";
    public const string ManageBackups = "backups.manage";
    public const string ViewAuditLogs = "audit.view";

    public static readonly (string Code, string Name, string Module)[] All =
    [
        (ManageUsers, "Manage users", "User Management"),
        (ManageRoles, "Manage roles & permissions", "User Management"),
        (ManageDestinations, "Manage tourism destinations", "Tourism"),
        (ApproveContent, "Approve & publish content", "Tourism"),
        (ManageHomestays, "Manage homestays", "Homestay"),
        (ApproveHomestays, "Verify & approve homestays", "Homestay"),
        (ManageBookings, "Manage bookings", "Booking"),
        (ManageEvents, "Manage events & festivals", "Events"),
        (ManageGallery, "Manage gallery", "Gallery"),
        (ManageCms, "Manage CMS content", "CMS"),
        (ManageInquiries, "Manage inquiries", "Inquiry"),
        (ManageComplaints, "Manage complaints", "Complaint"),
        (ModerateReviews, "Moderate reviews", "Review"),
        (ViewReports, "View reports & analytics", "Reports"),
        (ManageSettings, "Manage settings", "Settings"),
        (ManageBackups, "Manage backups", "System"),
        (ViewAuditLogs, "View audit logs", "System"),
    ];
}
