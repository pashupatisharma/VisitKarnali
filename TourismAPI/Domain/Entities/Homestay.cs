namespace TourismAPI.Domain.Entities;

/// <summary>HomestayMaster.</summary>
public class Homestay : AuditableEntity
{
    public int? OwnerUserId { get; set; }
    public User? OwnerUser { get; set; }

    public string PropertyName { get; set; } = string.Empty;
    public string? PropertyNameNepali { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string OwnerName { get; set; } = string.Empty;
    public string ContactNo { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string Address { get; set; } = string.Empty;
    public int? MunicipalityWard { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }

    /// <summary>Comma-separated list (e.g. "WiFi,Parking,Hot Water").</summary>
    public string? Facilities { get; set; }
    public string? HouseRules { get; set; }
    public string? RegistrationNumber { get; set; }
    public string? OwnershipDocument { get; set; }

    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public string? CoverImage { get; set; }
    public bool IsFeatured { get; set; }

    public HomestayStatus Status { get; set; } = HomestayStatus.PendingApproval;
    public string? VerificationRemarks { get; set; }
    public int? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }

    public decimal AverageRating { get; set; }
    public int ReviewCount { get; set; }
    public int ViewCount { get; set; }

    public ICollection<Room> Rooms { get; set; } = new List<Room>();
    public ICollection<Review> Reviews { get; set; } = new List<Review>();
    public ICollection<GalleryItem> Media { get; set; } = new List<GalleryItem>();
}

/// <summary>RoomMaster.</summary>
public class Room : AuditableEntity
{
    public int HomestayId { get; set; }
    public Homestay Homestay { get; set; } = null!;
    public string RoomName { get; set; } = string.Empty;
    public string RoomType { get; set; } = string.Empty;
    public int Capacity { get; set; }
    public decimal Price { get; set; }
    public string? Facilities { get; set; }
    public string? Description { get; set; }
    public string? Image { get; set; }
    public RoomStatus Status { get; set; } = RoomStatus.Available;
}

/// <summary>BookingMaster.</summary>
public class Booking : AuditableEntity
{
    public string BookingNumber { get; set; } = string.Empty;
    public int HomestayId { get; set; }
    public Homestay Homestay { get; set; } = null!;
    public int RoomId { get; set; }
    public Room Room { get; set; } = null!;
    public int? TouristUserId { get; set; }
    public User? TouristUser { get; set; }

    public string GuestName { get; set; } = string.Empty;
    public string Contact { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? Nationality { get; set; }
    public int NumberOfGuests { get; set; }
    public DateOnly CheckIn { get; set; }
    public DateOnly CheckOut { get; set; }
    public int Nights { get; set; }
    public decimal PricePerNight { get; set; }
    public decimal TotalAmount { get; set; }
    public string? SpecialRequest { get; set; }

    public BookingStatus BookingStatus { get; set; } = BookingStatus.Pending;
    public PaymentStatus PaymentStatus { get; set; } = PaymentStatus.Unpaid;
    public string? PaymentMethod { get; set; }
    public string? PaymentReference { get; set; }

    public string? OwnerRemarks { get; set; }
    public string? AlternativeSuggestion { get; set; }
    public DateTime? RespondedAt { get; set; }
    public DateTime? CheckedInAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public DateTime? CancelledAt { get; set; }
    public string? CancellationReason { get; set; }

    /// <summary>Secret code allowing a guest without an account to view/cancel/review the booking.</summary>
    public string AccessCode { get; set; } = string.Empty;
}

public class Review : AuditableEntity
{
    public int HomestayId { get; set; }
    public Homestay Homestay { get; set; } = null!;
    public int? BookingId { get; set; }
    public Booking? Booking { get; set; }
    public int? UserId { get; set; }
    public string ReviewerName { get; set; } = string.Empty;
    public int Rating { get; set; }
    public string? Title { get; set; }
    public string? Comment { get; set; }
    public ReviewStatus Status { get; set; } = ReviewStatus.Pending;
    public string? OwnerResponse { get; set; }
    public int? ModeratedBy { get; set; }
    public DateTime? ModeratedAt { get; set; }
}
