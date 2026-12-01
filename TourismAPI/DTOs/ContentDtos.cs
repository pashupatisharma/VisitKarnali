using System.ComponentModel.DataAnnotations;
using TourismAPI.Common;
using TourismAPI.Domain;

namespace TourismAPI.DTOs;

// ---------- Events ----------
public class EventQuery : PageQuery
{
    public EventType? Type { get; set; }
    public ContentStatus? Status { get; set; }
    /// <summary>"upcoming" (default for public), "past", "all".</summary>
    public string? When { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
    public bool? Featured { get; set; }
    public int? DestinationId { get; set; }
}

public record EventListItem(int Id, string EventName, string? EventNameNepali, string Slug, EventType EventType,
    DateTime StartDate, DateTime? EndDate, string? Venue, string? Image, bool IsFeatured, ContentStatus Status);

public record EventDetail(int Id, string EventName, string? EventNameNepali, string Slug, EventType EventType,
    DateTime StartDate, DateTime? EndDate, string? Venue, int? DestinationId, string? DestinationName,
    string? Description, string? DescriptionNepali, string? Image, decimal? Latitude, decimal? Longitude,
    string? Organizer, string? ContactInfo, bool IsFeatured, bool AllowRegistration, int? MaxParticipants,
    int RegisteredCount, ContentStatus Status, IReadOnlyList<MediaDto> Gallery);

public class EventRequest
{
    [Required, MaxLength(200)] public string EventName { get; set; } = string.Empty;
    [MaxLength(200)] public string? EventNameNepali { get; set; }
    public EventType EventType { get; set; }
    [Required] public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    [MaxLength(300)] public string? Venue { get; set; }
    public int? DestinationId { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    [MaxLength(500)] public string? Image { get; set; }
    [Range(-90, 90)] public decimal? Latitude { get; set; }
    [Range(-180, 180)] public decimal? Longitude { get; set; }
    [MaxLength(200)] public string? Organizer { get; set; }
    [MaxLength(300)] public string? ContactInfo { get; set; }
    public bool IsFeatured { get; set; }
    public bool AllowRegistration { get; set; }
    [Range(1, 1_000_000)] public int? MaxParticipants { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;
}

public class EventRegistrationRequest
{
    [Required, MaxLength(150)] public string Name { get; set; } = string.Empty;
    [EmailAddress, MaxLength(256)] public string? Email { get; set; }
    [Required, Phone, MaxLength(20)] public string Phone { get; set; } = string.Empty;
    [Range(1, 50)] public int NumberOfPeople { get; set; } = 1;
    [MaxLength(64)] public string? Country { get; set; }
}

public record EventParticipantDto(long Id, string Name, string? Email, string Phone, int NumberOfPeople, string? Country, DateTime RegisteredUtc);

// ---------- Banners ----------
public record BannerDto(int Id, string Title, string? TitleNepali, string? Subtitle, string Image, string? LinkUrl,
    string? ButtonText, int DisplayOrder, DateTime? StartDate, DateTime? EndDate, bool IsActive);

public class BannerRequest
{
    [Required, MaxLength(200)] public string Title { get; set; } = string.Empty;
    [MaxLength(200)] public string? TitleNepali { get; set; }
    [MaxLength(300)] public string? Subtitle { get; set; }
    [Required, MaxLength(500)] public string Image { get; set; } = string.Empty;
    [MaxLength(500)] public string? LinkUrl { get; set; }
    [MaxLength(50)] public string? ButtonText { get; set; }
    public int DisplayOrder { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public bool IsActive { get; set; } = true;
}

// ---------- Gallery ----------
public class GalleryQuery : PageQuery
{
    public MediaType? FileType { get; set; }
    public int? AlbumId { get; set; }
    public int? DestinationId { get; set; }
    public int? HomestayId { get; set; }
    public int? EventId { get; set; }
}

public record GalleryItemDto(int Id, MediaType FileType, string? FilePath, string? ThumbnailPath, string? VideoUrl,
    string? Caption, string? CaptionNepali, int DisplayOrder, bool IsPublished, long FileSize,
    int? AlbumId, int? DestinationId, int? HomestayId, int? EventId, DateTime CreatedAt);

public record AlbumDto(int Id, string Name, string? NameNepali, string? Description, string? CoverImage, int DisplayOrder,
    bool IsPublished, int PhotoCount, int VideoCount);

public class AlbumRequest
{
    [Required, MaxLength(200)] public string Name { get; set; } = string.Empty;
    [MaxLength(200)] public string? NameNepali { get; set; }
    [MaxLength(1000)] public string? Description { get; set; }
    [MaxLength(500)] public string? CoverImage { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPublished { get; set; } = true;
}

/// <summary>Multipart form for photo/video upload. Provide either File or VideoUrl.</summary>
public class GalleryUploadRequest
{
    public IFormFile? File { get; set; }
    [MaxLength(500), Url] public string? VideoUrl { get; set; }
    public MediaType FileType { get; set; } = MediaType.Photo;
    [MaxLength(500)] public string? Caption { get; set; }
    [MaxLength(500)] public string? CaptionNepali { get; set; }
    public int DisplayOrder { get; set; }
    public int? AlbumId { get; set; }
    public int? DestinationId { get; set; }
    public int? HomestayId { get; set; }
    public int? EventId { get; set; }
}

public class GalleryItemUpdateRequest
{
    [MaxLength(500)] public string? Caption { get; set; }
    [MaxLength(500)] public string? CaptionNepali { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPublished { get; set; } = true;
    public int? AlbumId { get; set; }
}

public record UploadResult(string Url, string? ThumbnailUrl, string FileName, string ContentType, long Size);

// ---------- CMS ----------
public class PostQuery : PageQuery
{
    public PostType? Type { get; set; }
    public ContentStatus? Status { get; set; }
    public string? Tag { get; set; }
}

public record PostListItem(int Id, PostType PostType, string Title, string? TitleNepali, string Slug, string? Summary,
    string? Image, string? Author, ContentStatus Status, DateTime? PublishedAt, bool IsPinned, int ViewCount);

public record PostDetail(int Id, PostType PostType, string Title, string? TitleNepali, string Slug, string? Summary,
    string? Body, string? BodyNepali, string? Image, string? Author, IReadOnlyList<string> Tags, ContentStatus Status,
    DateTime? PublishedAt, bool IsPinned, int ViewCount, string? MetaTitle, string? MetaDescription, DateTime CreatedAt, DateTime? UpdatedAt);

public class PostRequest
{
    public PostType PostType { get; set; }
    [Required, MaxLength(300)] public string Title { get; set; } = string.Empty;
    [MaxLength(300)] public string? TitleNepali { get; set; }
    [MaxLength(320)] public string? Slug { get; set; }
    [MaxLength(1000)] public string? Summary { get; set; }
    public string? Body { get; set; }
    public string? BodyNepali { get; set; }
    [MaxLength(500)] public string? Image { get; set; }
    [MaxLength(150)] public string? Author { get; set; }
    public List<string>? Tags { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;
    public DateTime? PublishedAt { get; set; }
    public bool IsPinned { get; set; }
    [MaxLength(200)] public string? MetaTitle { get; set; }
    [MaxLength(500)] public string? MetaDescription { get; set; }
}

public record DownloadDto(int Id, string Title, string? TitleNepali, string? Category, string FilePath, string OriginalFileName,
    string ContentType, long FileSize, int DownloadCount, bool IsPublished, DateTime CreatedAt);

public class DownloadUploadRequest
{
    [Required] public IFormFile File { get; set; } = null!;
    [Required, MaxLength(300)] public string Title { get; set; } = string.Empty;
    [MaxLength(300)] public string? TitleNepali { get; set; }
    [MaxLength(100)] public string? Category { get; set; }
    public bool IsPublished { get; set; } = true;
}

// ---------- Settings ----------
public record SettingDto(string Key, string? Value, string Group, bool IsPublic);
public record UpdateSettingsRequest([Required] Dictionary<string, string?> Values);
