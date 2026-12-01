using System.ComponentModel.DataAnnotations;
using TourismAPI.Common;
using TourismAPI.Domain;

namespace TourismAPI.DTOs;

public class HomestayQuery : PageQuery
{
    /// <summary>Matches address / property name.</summary>
    public string? Location { get; set; }
    public int? Ward { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    [Range(0, 5)] public decimal? MinRating { get; set; }
    /// <summary>Comma separated; every listed facility must be offered.</summary>
    public string? Facilities { get; set; }
    public int? Guests { get; set; }
    public DateOnly? CheckIn { get; set; }
    public DateOnly? CheckOut { get; set; }
    public HomestayStatus? Status { get; set; }
    public bool? Featured { get; set; }
    /// <summary>"rating", "price", "price_desc", "newest", "name".</summary>
    public string? Sort { get; set; }
}

public record HomestayListItem(
    int Id, string PropertyName, string? PropertyNameNepali, string Slug, string OwnerName, string Address,
    int? MunicipalityWard, string? CoverImage, IReadOnlyList<string> Facilities, decimal? MinPrice, int RoomCount,
    int MaxCapacity, decimal AverageRating, int ReviewCount, decimal? Latitude, decimal? Longitude,
    bool IsFeatured, HomestayStatus Status, DateTime CreatedAt);

public record RoomDto(int Id, int HomestayId, string RoomName, string RoomType, int Capacity, decimal Price,
    IReadOnlyList<string> Facilities, string? Description, string? Image, RoomStatus Status);

public record ReviewDto(int Id, int HomestayId, string? HomestayName, string ReviewerName, int Rating, string? Title, string? Comment,
    ReviewStatus Status, string? OwnerResponse, DateTime CreatedAt);

public record HomestayDetail(
    int Id, string PropertyName, string? PropertyNameNepali, string Slug, int? OwnerUserId, string OwnerName,
    string ContactNo, string? Email, string Address, int? MunicipalityWard, string? Description, string? DescriptionNepali,
    IReadOnlyList<string> Facilities, string? HouseRules, string? RegistrationNumber, decimal? Latitude, decimal? Longitude,
    string? CoverImage, bool IsFeatured, HomestayStatus Status, string? VerificationRemarks, DateTime? ApprovedAt,
    decimal AverageRating, int ReviewCount, int ViewCount, decimal? MinPrice,
    IReadOnlyList<RoomDto> Rooms, IReadOnlyList<MediaDto> Photos, IReadOnlyList<MediaDto> Videos,
    IReadOnlyList<ReviewDto> RecentReviews, IReadOnlyDictionary<int, int> RatingBreakdown, DateTime CreatedAt);

public class HomestayRequest
{
    [Required, MaxLength(200)] public string PropertyName { get; set; } = string.Empty;
    [MaxLength(200)] public string? PropertyNameNepali { get; set; }
    [Required, MaxLength(150)] public string OwnerName { get; set; } = string.Empty;
    [Required, Phone, MaxLength(20)] public string ContactNo { get; set; } = string.Empty;
    [EmailAddress, MaxLength(256)] public string? Email { get; set; }
    [Required, MaxLength(300)] public string Address { get; set; } = string.Empty;
    [Range(1, 50)] public int? MunicipalityWard { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public List<string>? Facilities { get; set; }
    public string? HouseRules { get; set; }
    [MaxLength(100)] public string? RegistrationNumber { get; set; }
    [MaxLength(500)] public string? OwnershipDocument { get; set; }
    [Range(-90, 90)] public decimal? Latitude { get; set; }
    [Range(-180, 180)] public decimal? Longitude { get; set; }
    [MaxLength(500)] public string? CoverImage { get; set; }
    /// <summary>Staff only: link the listing to an existing Homestay Owner account.</summary>
    public int? OwnerUserId { get; set; }
    /// <summary>Staff only.</summary>
    public bool IsFeatured { get; set; }
}

public class RoomRequest
{
    [Required, MaxLength(100)] public string RoomName { get; set; } = string.Empty;
    [Required, MaxLength(50)] public string RoomType { get; set; } = string.Empty;
    [Range(1, 50)] public int Capacity { get; set; }
    [Range(0, 1_000_000)] public decimal Price { get; set; }
    public List<string>? Facilities { get; set; }
    public string? Description { get; set; }
    [MaxLength(500)] public string? Image { get; set; }
    public RoomStatus Status { get; set; } = RoomStatus.Available;
}

public record HomestayDecisionRequest([Required] HomestayStatus Status, [MaxLength(1000)] string? Remarks);

public record BookedRange(int? BookingId, DateOnly CheckIn, DateOnly CheckOut, BookingStatus Status);

public record RoomAvailability(int RoomId, string RoomName, string RoomType, int Capacity, decimal Price, RoomStatus Status,
    bool IsAvailableForRange, IReadOnlyList<BookedRange> BookedRanges);

// ---------- Booking ----------
public class CreateBookingRequest
{
    [Required] public int RoomId { get; set; }
    [Required, MaxLength(150)] public string GuestName { get; set; } = string.Empty;
    [Required, Phone, MaxLength(20)] public string Contact { get; set; } = string.Empty;
    [EmailAddress, MaxLength(256)] public string? Email { get; set; }
    [MaxLength(64)] public string? Nationality { get; set; }
    [Range(1, 50)] public int NumberOfGuests { get; set; } = 1;
    [Required] public DateOnly CheckIn { get; set; }
    [Required] public DateOnly CheckOut { get; set; }
    [MaxLength(1000)] public string? SpecialRequest { get; set; }
}

public class BookingQuery : PageQuery
{
    public int? HomestayId { get; set; }
    public BookingStatus? Status { get; set; }
    public PaymentStatus? PaymentStatus { get; set; }
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
}

public record BookingDto(
    int Id, string BookingNumber, int HomestayId, string HomestayName, string? HomestayContact, int RoomId, string RoomName, string RoomType,
    int? TouristUserId, string GuestName, string Contact, string? Email, string? Nationality, int NumberOfGuests,
    DateOnly CheckIn, DateOnly CheckOut, int Nights, decimal PricePerNight, decimal TotalAmount, string? SpecialRequest,
    BookingStatus BookingStatus, PaymentStatus PaymentStatus, string? PaymentMethod, string? PaymentReference,
    string? OwnerRemarks, string? AlternativeSuggestion, DateTime? RespondedAt, DateTime? CheckedInAt, DateTime? CompletedAt,
    DateTime? CancelledAt, string? CancellationReason, bool CanReview, DateTime CreatedAt);

public record BookingCreatedResponse(BookingDto Booking, string AccessCode);

public record BookingDecisionRequest(bool Accept, [MaxLength(1000)] string? Remarks, [MaxLength(1000)] string? AlternativeSuggestion);

public record CancelBookingRequest([MaxLength(1000)] string? Reason, [MaxLength(64)] string? AccessCode);

public record PaymentUpdateRequest([Required] PaymentStatus PaymentStatus, [MaxLength(50)] string? PaymentMethod, [MaxLength(100)] string? PaymentReference);

public record CreateReviewRequest(
    [Required, MaxLength(32)] string BookingNumber,
    [MaxLength(64)] string? AccessCode,
    [Range(1, 5)] int Rating,
    [MaxLength(200)] string? Title,
    [MaxLength(2000)] string? Comment);

public class ReviewQuery : PageQuery
{
    public int? HomestayId { get; set; }
    public ReviewStatus? Status { get; set; }
}

public record ModerateReviewRequest([Required] ReviewStatus Status);

public record OwnerResponseRequest([Required, MaxLength(2000)] string Response);
