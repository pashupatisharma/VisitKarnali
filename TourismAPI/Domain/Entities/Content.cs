namespace TourismAPI.Domain.Entities;

/// <summary>EventMaster – events, festivals and tourism promotions.</summary>
public class Event : AuditableEntity
{
    public string EventName { get; set; } = string.Empty;
    public string? EventNameNepali { get; set; }
    public string Slug { get; set; } = string.Empty;
    public EventType EventType { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public string? Venue { get; set; }
    public int? DestinationId { get; set; }
    public TourismDestination? Destination { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public string? Image { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public string? Organizer { get; set; }
    public string? ContactInfo { get; set; }
    public bool IsFeatured { get; set; }
    public bool AllowRegistration { get; set; }
    public int? MaxParticipants { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;

    public ICollection<EventParticipant> Participants { get; set; } = new List<EventParticipant>();
}

public class EventParticipant
{
    public long Id { get; set; }
    public int EventId { get; set; }
    public Event Event { get; set; } = null!;
    public int? UserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string Phone { get; set; } = string.Empty;
    public int NumberOfPeople { get; set; } = 1;
    public string? Country { get; set; }
    public DateTime RegisteredUtc { get; set; } = DateTime.UtcNow;
}

public class Banner : AuditableEntity
{
    public string Title { get; set; } = string.Empty;
    public string? TitleNepali { get; set; }
    public string? Subtitle { get; set; }
    public string Image { get; set; } = string.Empty;
    public string? LinkUrl { get; set; }
    public string? ButtonText { get; set; }
    public int DisplayOrder { get; set; }
    public DateTime? StartDate { get; set; }
    public DateTime? EndDate { get; set; }
    public bool IsActive { get; set; } = true;
}

public class GalleryAlbum : AuditableEntity
{
    public string Name { get; set; } = string.Empty;
    public string? NameNepali { get; set; }
    public string? Description { get; set; }
    public string? CoverImage { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPublished { get; set; } = true;

    public ICollection<GalleryItem> Items { get; set; } = new List<GalleryItem>();
}

/// <summary>GalleryMaster – photos and videos, optionally linked to an album, destination, homestay or event.</summary>
public class GalleryItem : AuditableEntity
{
    public MediaType FileType { get; set; }
    /// <summary>Relative path of an uploaded file (photo or self-hosted video).</summary>
    public string? FilePath { get; set; }
    public string? ThumbnailPath { get; set; }
    /// <summary>External video URL (YouTube/Vimeo) when not self-hosted.</summary>
    public string? VideoUrl { get; set; }
    public string? Caption { get; set; }
    public string? CaptionNepali { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsPublished { get; set; } = true;
    public long FileSize { get; set; }

    public int? AlbumId { get; set; }
    public GalleryAlbum? Album { get; set; }
    public int? DestinationId { get; set; }
    public TourismDestination? Destination { get; set; }
    public int? HomestayId { get; set; }
    public Homestay? Homestay { get; set; }
    public int? EventId { get; set; }
    public Event? Event { get; set; }
}

/// <summary>CMS – news, notices, tourism articles, blogs and static pages.</summary>
public class ContentPost : AuditableEntity
{
    public PostType PostType { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? TitleNepali { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string? Summary { get; set; }
    public string? Body { get; set; }
    public string? BodyNepali { get; set; }
    public string? Image { get; set; }
    public string? Author { get; set; }
    public string? Tags { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;
    public DateTime? PublishedAt { get; set; }
    public bool IsPinned { get; set; }
    public int ViewCount { get; set; }
    public string? MetaTitle { get; set; }
    public string? MetaDescription { get; set; }
}

public class DownloadFile : AuditableEntity
{
    public string Title { get; set; } = string.Empty;
    public string? TitleNepali { get; set; }
    public string? Category { get; set; }
    public string FilePath { get; set; } = string.Empty;
    public string OriginalFileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long FileSize { get; set; }
    public int DownloadCount { get; set; }
    public bool IsPublished { get; set; } = true;
}
