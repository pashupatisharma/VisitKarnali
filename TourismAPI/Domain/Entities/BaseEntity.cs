namespace TourismAPI.Domain.Entities;

public abstract class BaseEntity
{
    public int Id { get; set; }
}

/// <summary>Entity with audit trail columns and soft-delete support.</summary>
public abstract class AuditableEntity : BaseEntity
{
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int? CreatedBy { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public int? UpdatedBy { get; set; }
    public bool IsDeleted { get; set; }
}
