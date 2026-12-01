using System.ComponentModel.DataAnnotations;
using TourismAPI.Common;
using TourismAPI.Domain;

namespace TourismAPI.DTOs;

public class DestinationQuery : PageQuery
{
    public DestinationCategory? Category { get; set; }
    public ContentStatus? Status { get; set; }
    public bool? Featured { get; set; }
    public int? WardNo { get; set; }
    /// <summary>"name" (default), "popular", "newest".</summary>
    public string? Sort { get; set; }
}

public record DestinationListItem(
    int Id, string NameEnglish, string? NameNepali, string Slug, DestinationCategory Category,
    string? ShortDescription, string? CoverImage, decimal? Latitude, decimal? Longitude,
    string? Address, bool IsFeatured, int ViewCount, ContentStatus Status, DateTime CreatedAt);

public record MediaDto(int Id, MediaType FileType, string? FilePath, string? ThumbnailPath, string? VideoUrl, string? Caption, string? CaptionNepali);

public record NearbyItem(int Id, string Name, string? Slug, string Type, string? Image, decimal Latitude, decimal Longitude, double DistanceKm);

public record DestinationDetail(
    int Id, string NameEnglish, string? NameNepali, string Slug, DestinationCategory Category,
    string? ShortDescription, string? Description, string? DescriptionNepali, string? History,
    string? ReligiousImportance, string? CulturalSignificance, string? Transportation, string? ContactDetails,
    string? OpeningHours, string? EntryFee, decimal? Latitude, decimal? Longitude, string? Address, int? WardNo,
    string? CoverImage, bool IsFeatured, int ViewCount, ContentStatus Status, string? ReviewRemarks,
    string? MetaTitle, string? MetaDescription, DateTime CreatedAt, DateTime? UpdatedAt,
    IReadOnlyList<MediaDto> Photos, IReadOnlyList<MediaDto> Videos,
    IReadOnlyList<NearbyItem> NearbyAttractions, IReadOnlyList<NearbyItem> NearbyHomestays,
    IReadOnlyList<EventListItem> UpcomingEvents, string ShareUrl);

public class DestinationRequest
{
    [Required, MaxLength(200)] public string NameEnglish { get; set; } = string.Empty;
    [MaxLength(200)] public string? NameNepali { get; set; }
    public DestinationCategory Category { get; set; }
    [MaxLength(500)] public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public string? History { get; set; }
    public string? ReligiousImportance { get; set; }
    public string? CulturalSignificance { get; set; }
    public string? Transportation { get; set; }
    public string? ContactDetails { get; set; }
    [MaxLength(200)] public string? OpeningHours { get; set; }
    [MaxLength(200)] public string? EntryFee { get; set; }
    [Range(-90, 90)] public decimal? Latitude { get; set; }
    [Range(-180, 180)] public decimal? Longitude { get; set; }
    [MaxLength(300)] public string? Address { get; set; }
    [Range(1, 50)] public int? WardNo { get; set; }
    [MaxLength(500)] public string? CoverImage { get; set; }
    public bool IsFeatured { get; set; }
    [MaxLength(200)] public string? MetaTitle { get; set; }
    [MaxLength(500)] public string? MetaDescription { get; set; }
    /// <summary>When true the item is submitted for approval immediately (otherwise saved as draft).</summary>
    public bool SubmitForApproval { get; set; }
}

public record ReviewDecisionRequest(bool Approve, [MaxLength(1000)] string? Remarks);

// ---------- Packages ----------
public class PackageQuery : PageQuery
{
    public ContentStatus? Status { get; set; }
    public bool? Featured { get; set; }
}

public record PackageDto(
    int Id, string TitleEnglish, string? TitleNepali, string Slug, string? Description, string? DescriptionNepali,
    int DurationDays, decimal? Price, string? Inclusions, string? Exclusions, string? Itinerary,
    IReadOnlyList<int> DestinationIds, string? ContactInfo, string? CoverImage, bool IsFeatured, ContentStatus Status);

public class PackageRequest
{
    [Required, MaxLength(200)] public string TitleEnglish { get; set; } = string.Empty;
    [MaxLength(200)] public string? TitleNepali { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    [Range(1, 365)] public int DurationDays { get; set; } = 1;
    [Range(0, 10_000_000)] public decimal? Price { get; set; }
    public string? Inclusions { get; set; }
    public string? Exclusions { get; set; }
    public string? Itinerary { get; set; }
    public List<int>? DestinationIds { get; set; }
    [MaxLength(300)] public string? ContactInfo { get; set; }
    [MaxLength(500)] public string? CoverImage { get; set; }
    public bool IsFeatured { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;
}

// ---------- Local products (cuisine & handicraft) ----------
public record LocalProductDto(int Id, LocalProductType Type, string NameEnglish, string? NameNepali, string? Description,
    string? DescriptionNepali, string? WhereToFind, string? Image, int DisplayOrder, ContentStatus Status);

public class LocalProductRequest
{
    public LocalProductType Type { get; set; }
    [Required, MaxLength(200)] public string NameEnglish { get; set; } = string.Empty;
    [MaxLength(200)] public string? NameNepali { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    [MaxLength(500)] public string? WhereToFind { get; set; }
    [MaxLength(500)] public string? Image { get; set; }
    public int DisplayOrder { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Published;
}

// ---------- Transport ----------
public record TransportDto(int Id, TransportMode Mode, string Title, string? Route, string? Description, string? Schedule,
    string? Fare, string? ContactNo, int DisplayOrder, bool IsActive);

public class TransportRequest
{
    public TransportMode Mode { get; set; }
    [Required, MaxLength(200)] public string Title { get; set; } = string.Empty;
    [MaxLength(300)] public string? Route { get; set; }
    public string? Description { get; set; }
    [MaxLength(500)] public string? Schedule { get; set; }
    [MaxLength(200)] public string? Fare { get; set; }
    [MaxLength(50)] public string? ContactNo { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

// ---------- Emergency contacts ----------
public record EmergencyContactDto(int Id, EmergencyCategory Category, string Name, string? NameNepali, string Phone,
    string? AlternatePhone, string? Address, int DisplayOrder, bool IsActive);

public class EmergencyContactRequest
{
    public EmergencyCategory Category { get; set; }
    [Required, MaxLength(200)] public string Name { get; set; } = string.Empty;
    [MaxLength(200)] public string? NameNepali { get; set; }
    [Required, MaxLength(50)] public string Phone { get; set; } = string.Empty;
    [MaxLength(50)] public string? AlternatePhone { get; set; }
    [MaxLength(300)] public string? Address { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

// ---------- GIS ----------
public record MapMarker(string Type, int Id, string Name, string? NameNepali, string? Slug, string? Category,
    decimal Latitude, decimal Longitude, string? Image, string? Extra);

public class NearbyQuery
{
    [Range(-90, 90)] public decimal Lat { get; set; }
    [Range(-180, 180)] public decimal Lng { get; set; }
    [Range(0.1, 200)] public double RadiusKm { get; set; } = 10;
    /// <summary>destination, homestay, event – or null for all.</summary>
    public string? Type { get; set; }
}

// ---------- Search ----------
public record SearchResultItem(string Type, int Id, string Title, string? TitleNepali, string? Slug, string? Summary, string? Image);
