namespace TourismAPI.Domain.Entities;

/// <summary>TourismDestination master table (Chapter 8) plus detail-page fields (Chapter 7).</summary>
public class TourismDestination : AuditableEntity
{
    public string NameEnglish { get; set; } = string.Empty;
    public string? NameNepali { get; set; }
    public string Slug { get; set; } = string.Empty;
    public DestinationCategory Category { get; set; }

    public string? ShortDescription { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public string? History { get; set; }
    public string? ReligiousImportance { get; set; }
    public string? CulturalSignificance { get; set; }
    public string? Transportation { get; set; }
    public string? ContactDetails { get; set; }
    public string? OpeningHours { get; set; }
    public string? EntryFee { get; set; }

    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public string? Address { get; set; }
    public int? WardNo { get; set; }

    public string? CoverImage { get; set; }
    public bool IsFeatured { get; set; }
    public int ViewCount { get; set; }

    public ContentStatus Status { get; set; } = ContentStatus.Draft;
    public string? ReviewRemarks { get; set; }
    public int? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }

    public string? MetaTitle { get; set; }
    public string? MetaDescription { get; set; }

    public ICollection<GalleryItem> Media { get; set; } = new List<GalleryItem>();
}

public class TourismPackage : AuditableEntity
{
    public string TitleEnglish { get; set; } = string.Empty;
    public string? TitleNepali { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public int DurationDays { get; set; }
    public decimal? Price { get; set; }
    public string? Inclusions { get; set; }
    public string? Exclusions { get; set; }
    public string? Itinerary { get; set; }
    public string? DestinationIds { get; set; }
    public string? ContactInfo { get; set; }
    public string? CoverImage { get; set; }
    public bool IsFeatured { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Draft;
}

/// <summary>Local cuisine and handicraft promotion.</summary>
public class LocalProduct : AuditableEntity
{
    public LocalProductType Type { get; set; }
    public string NameEnglish { get; set; } = string.Empty;
    public string? NameNepali { get; set; }
    public string? Description { get; set; }
    public string? DescriptionNepali { get; set; }
    public string? WhereToFind { get; set; }
    public string? Image { get; set; }
    public int DisplayOrder { get; set; }
    public ContentStatus Status { get; set; } = ContentStatus.Published;
}

public class TransportInfo : AuditableEntity
{
    public TransportMode Mode { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Route { get; set; }
    public string? Description { get; set; }
    public string? Schedule { get; set; }
    public string? Fare { get; set; }
    public string? ContactNo { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class EmergencyContact : AuditableEntity
{
    public EmergencyCategory Category { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? NameNepali { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string? AlternatePhone { get; set; }
    public string? Address { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
}
