using System.Linq.Expressions;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using TourismAPI.Domain.Entities;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Data;

public class TourismDbContext(DbContextOptions<TourismDbContext> options, ICurrentUser currentUser) : DbContext(options)
{
    // Identity & security
    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<LoginHistory> LoginHistories => Set<LoginHistory>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    // Tourism
    public DbSet<TourismDestination> Destinations => Set<TourismDestination>();
    public DbSet<TourismPackage> Packages => Set<TourismPackage>();
    public DbSet<LocalProduct> LocalProducts => Set<LocalProduct>();
    public DbSet<TransportInfo> TransportInfos => Set<TransportInfo>();
    public DbSet<EmergencyContact> EmergencyContacts => Set<EmergencyContact>();

    // Homestay & booking
    public DbSet<Homestay> Homestays => Set<Homestay>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Review> Reviews => Set<Review>();

    // Engagement
    public DbSet<Inquiry> Inquiries => Set<Inquiry>();
    public DbSet<Complaint> Complaints => Set<Complaint>();
    public DbSet<ComplaintUpdate> ComplaintUpdates => Set<ComplaintUpdate>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<EmailLog> EmailLogs => Set<EmailLog>();
    public DbSet<VisitorLog> VisitorLogs => Set<VisitorLog>();
    public DbSet<SiteSetting> SiteSettings => Set<SiteSetting>();

    // Content
    public DbSet<Event> Events => Set<Event>();
    public DbSet<EventParticipant> EventParticipants => Set<EventParticipant>();
    public DbSet<Banner> Banners => Set<Banner>();
    public DbSet<GalleryAlbum> GalleryAlbums => Set<GalleryAlbum>();
    public DbSet<GalleryItem> GalleryItems => Set<GalleryItem>();
    public DbSet<ContentPost> ContentPosts => Set<ContentPost>();
    public DbSet<DownloadFile> DownloadFiles => Set<DownloadFile>();

    /// <summary>Properties never written to the audit trail.</summary>
    private static readonly HashSet<string> SensitiveProperties =
        [nameof(User.PasswordHash), nameof(User.PasswordResetTokenHash), nameof(Booking.AccessCode)];

    /// <summary>High-churn counters that would only add noise to the audit trail.</summary>
    private static readonly HashSet<string> NoiseProperties =
    [
        nameof(User.LastLoginAt), nameof(User.FailedLoginAttempts), nameof(User.LockoutEndUtc),
        nameof(TourismDestination.ViewCount), nameof(Homestay.AverageRating), nameof(Homestay.ReviewCount),
        nameof(DownloadFile.DownloadCount), nameof(AuditableEntity.UpdatedAt), nameof(AuditableEntity.UpdatedBy)
    ];

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        // Global defaults
        foreach (var entityType in b.Model.GetEntityTypes())
        {
            foreach (var p in entityType.GetProperties())
            {
                if (p.ClrType == typeof(decimal) || p.ClrType == typeof(decimal?))
                {
                    var isCoordinate = p.Name is "Latitude" or "Longitude";
                    p.SetPrecision(isCoordinate ? 10 : 18);
                    p.SetScale(isCoordinate ? 7 : 2);
                }
            }

            // Soft-delete filter for auditable entities
            if (typeof(AuditableEntity).IsAssignableFrom(entityType.ClrType))
            {
                var param = Expression.Parameter(entityType.ClrType, "e");
                var body = Expression.Equal(
                    Expression.Property(param, nameof(AuditableEntity.IsDeleted)),
                    Expression.Constant(false));
                b.Entity(entityType.ClrType).HasQueryFilter(Expression.Lambda(body, param));
            }
        }

        // ---------- Identity ----------
        b.Entity<Role>(e =>
        {
            e.ToTable("RoleMaster");
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.Property(x => x.DisplayName).HasMaxLength(128);
            e.HasIndex(x => x.Name).IsUnique();
        });
        b.Entity<Permission>(e =>
        {
            e.Property(x => x.Code).HasMaxLength(64).IsRequired();
            e.Property(x => x.Name).HasMaxLength(128);
            e.Property(x => x.Module).HasMaxLength(64);
            e.HasIndex(x => x.Code).IsUnique();
        });
        b.Entity<RolePermission>(e =>
        {
            e.HasKey(x => new { x.RoleId, x.PermissionId });
            e.HasOne(x => x.Role).WithMany(r => r.RolePermissions).HasForeignKey(x => x.RoleId);
            e.HasOne(x => x.Permission).WithMany(p => p.RolePermissions).HasForeignKey(x => x.PermissionId);
        });
        b.Entity<User>(e =>
        {
            e.ToTable("UserMaster");
            e.Property(x => x.FullName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Username).HasMaxLength(64).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(20);
            e.Property(x => x.PasswordHash).HasMaxLength(100).IsRequired();
            e.Property(x => x.PreferredLanguage).HasMaxLength(5);
            e.Property(x => x.PasswordResetTokenHash).HasMaxLength(128);
            e.HasIndex(x => x.Username).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => x.Email).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasOne(x => x.Role).WithMany(r => r.Users).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<RefreshToken>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            e.Property(x => x.ReplacedByTokenHash).HasMaxLength(128);
            e.Property(x => x.CreatedByIp).HasMaxLength(64);
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasOne(x => x.User).WithMany(u => u.RefreshTokens).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<LoginHistory>(e =>
        {
            e.Property(x => x.Username).HasMaxLength(256);
            e.Property(x => x.FailureReason).HasMaxLength(256);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(512);
            e.HasIndex(x => x.TimestampUtc);
            e.HasIndex(x => x.UserId);
        });
        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.Action).HasMaxLength(32);
            e.Property(x => x.EntityName).HasMaxLength(64);
            e.Property(x => x.EntityId).HasMaxLength(64);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.HasIndex(x => x.TimestampUtc);
            e.HasIndex(x => new { x.EntityName, x.EntityId });
        });

        // ---------- Tourism ----------
        b.Entity<TourismDestination>(e =>
        {
            e.ToTable("TourismDestination");
            e.Property(x => x.NameEnglish).HasMaxLength(200).IsRequired();
            e.Property(x => x.NameNepali).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(220).IsRequired();
            e.Property(x => x.ShortDescription).HasMaxLength(500);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.CoverImage).HasMaxLength(500);
            e.Property(x => x.OpeningHours).HasMaxLength(200);
            e.Property(x => x.EntryFee).HasMaxLength(200);
            e.Property(x => x.ReviewRemarks).HasMaxLength(1000);
            e.Property(x => x.MetaTitle).HasMaxLength(200);
            e.Property(x => x.MetaDescription).HasMaxLength(500);
            e.HasIndex(x => x.Slug).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => new { x.Status, x.Category });
            e.HasIndex(x => x.IsFeatured);
        });
        b.Entity<TourismPackage>(e =>
        {
            e.Property(x => x.TitleEnglish).HasMaxLength(200).IsRequired();
            e.Property(x => x.TitleNepali).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(220).IsRequired();
            e.Property(x => x.DestinationIds).HasMaxLength(500);
            e.Property(x => x.ContactInfo).HasMaxLength(300);
            e.Property(x => x.CoverImage).HasMaxLength(500);
            e.HasIndex(x => x.Slug).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => x.Status);
        });
        b.Entity<LocalProduct>(e =>
        {
            e.Property(x => x.NameEnglish).HasMaxLength(200).IsRequired();
            e.Property(x => x.NameNepali).HasMaxLength(200);
            e.Property(x => x.WhereToFind).HasMaxLength(500);
            e.Property(x => x.Image).HasMaxLength(500);
            e.HasIndex(x => new { x.Type, x.Status });
        });
        b.Entity<TransportInfo>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Route).HasMaxLength(300);
            e.Property(x => x.Schedule).HasMaxLength(500);
            e.Property(x => x.Fare).HasMaxLength(200);
            e.Property(x => x.ContactNo).HasMaxLength(50);
        });
        b.Entity<EmergencyContact>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.NameNepali).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(50).IsRequired();
            e.Property(x => x.AlternatePhone).HasMaxLength(50);
            e.Property(x => x.Address).HasMaxLength(300);
        });

        // ---------- Homestay ----------
        b.Entity<Homestay>(e =>
        {
            e.ToTable("HomestayMaster");
            e.Property(x => x.PropertyName).HasMaxLength(200).IsRequired();
            e.Property(x => x.PropertyNameNepali).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(220).IsRequired();
            e.Property(x => x.OwnerName).HasMaxLength(150).IsRequired();
            e.Property(x => x.ContactNo).HasMaxLength(20).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Address).HasMaxLength(300).IsRequired();
            e.Property(x => x.Facilities).HasMaxLength(1000);
            e.Property(x => x.RegistrationNumber).HasMaxLength(100);
            e.Property(x => x.OwnershipDocument).HasMaxLength(500);
            e.Property(x => x.CoverImage).HasMaxLength(500);
            e.Property(x => x.VerificationRemarks).HasMaxLength(1000);
            e.Property(x => x.AverageRating).HasPrecision(3, 2);
            e.HasIndex(x => x.Slug).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => x.Status);
            e.HasIndex(x => x.OwnerUserId);
            e.HasOne(x => x.OwnerUser).WithMany().HasForeignKey(x => x.OwnerUserId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<Room>(e =>
        {
            e.ToTable("RoomMaster");
            e.Property(x => x.RoomName).HasMaxLength(100).IsRequired();
            e.Property(x => x.RoomType).HasMaxLength(50).IsRequired();
            e.Property(x => x.Facilities).HasMaxLength(1000);
            e.Property(x => x.Image).HasMaxLength(500);
            e.HasOne(x => x.Homestay).WithMany(h => h.Rooms).HasForeignKey(x => x.HomestayId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Booking>(e =>
        {
            e.ToTable("BookingMaster");
            e.Property(x => x.BookingNumber).HasMaxLength(32).IsRequired();
            e.Property(x => x.GuestName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Contact).HasMaxLength(20).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Nationality).HasMaxLength(64);
            e.Property(x => x.SpecialRequest).HasMaxLength(1000);
            e.Property(x => x.PaymentMethod).HasMaxLength(50);
            e.Property(x => x.PaymentReference).HasMaxLength(100);
            e.Property(x => x.OwnerRemarks).HasMaxLength(1000);
            e.Property(x => x.AlternativeSuggestion).HasMaxLength(1000);
            e.Property(x => x.CancellationReason).HasMaxLength(1000);
            e.Property(x => x.AccessCode).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.BookingNumber).IsUnique();
            e.HasIndex(x => new { x.RoomId, x.CheckIn, x.CheckOut });
            e.HasIndex(x => new { x.HomestayId, x.BookingStatus });
            e.HasIndex(x => x.TouristUserId);
            e.HasOne(x => x.Homestay).WithMany().HasForeignKey(x => x.HomestayId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Room).WithMany().HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.TouristUser).WithMany().HasForeignKey(x => x.TouristUserId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<Review>(e =>
        {
            e.Property(x => x.ReviewerName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200);
            e.Property(x => x.Comment).HasMaxLength(2000);
            e.Property(x => x.OwnerResponse).HasMaxLength(2000);
            e.HasIndex(x => new { x.HomestayId, x.Status });
            e.HasIndex(x => x.BookingId).IsUnique().HasFilter("[BookingId] IS NOT NULL AND [IsDeleted] = 0");
            e.HasOne(x => x.Homestay).WithMany(h => h.Reviews).HasForeignKey(x => x.HomestayId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.NoAction);
            e.ToTable(t => t.HasCheckConstraint("CK_Review_Rating", "[Rating] BETWEEN 1 AND 5"));
        });

        // ---------- Engagement ----------
        b.Entity<Inquiry>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256).IsRequired();
            e.Property(x => x.Phone).HasMaxLength(20);
            e.Property(x => x.Country).HasMaxLength(64);
            e.Property(x => x.Subject).HasMaxLength(200).IsRequired();
            e.Property(x => x.Message).HasMaxLength(4000).IsRequired();
            e.Property(x => x.Reply).HasMaxLength(4000);
            e.HasIndex(x => x.Status);
            e.HasOne(x => x.Homestay).WithMany().HasForeignKey(x => x.HomestayId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Destination).WithMany().HasForeignKey(x => x.DestinationId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<Complaint>(e =>
        {
            e.Property(x => x.TrackingNumber).HasMaxLength(32).IsRequired();
            e.Property(x => x.CitizenName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Phone).HasMaxLength(20).IsRequired();
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(4000).IsRequired();
            e.Property(x => x.AttachmentPath).HasMaxLength(500);
            e.Property(x => x.ReviewRemarks).HasMaxLength(2000);
            e.Property(x => x.ResolutionDetails).HasMaxLength(4000);
            e.Property(x => x.FeedbackComment).HasMaxLength(2000);
            e.HasIndex(x => x.TrackingNumber).IsUnique();
            e.HasIndex(x => x.Status);
            e.HasOne(x => x.AssignedToUser).WithMany().HasForeignKey(x => x.AssignedToUserId).OnDelete(DeleteBehavior.SetNull);
            e.ToTable(t => t.HasCheckConstraint("CK_Complaint_Feedback", "[FeedbackRating] IS NULL OR [FeedbackRating] BETWEEN 1 AND 5"));
        });
        b.Entity<ComplaintUpdate>(e =>
        {
            e.Property(x => x.Remarks).HasMaxLength(2000);
            e.Property(x => x.UpdatedByName).HasMaxLength(150);
            e.HasOne(x => x.Complaint).WithMany(c => c.Updates).HasForeignKey(x => x.ComplaintId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Notification>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Message).HasMaxLength(1000).IsRequired();
            e.Property(x => x.Link).HasMaxLength(500);
            e.HasIndex(x => new { x.UserId, x.IsRead });
        });
        b.Entity<EmailLog>(e =>
        {
            e.Property(x => x.To).HasMaxLength(256);
            e.Property(x => x.Subject).HasMaxLength(300);
            e.Property(x => x.Error).HasMaxLength(2000);
        });
        b.Entity<VisitorLog>(e =>
        {
            e.Property(x => x.Path).HasMaxLength(500);
            e.Property(x => x.PageType).HasMaxLength(50);
            e.Property(x => x.VisitorId).HasMaxLength(64);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(512);
            e.Property(x => x.Referrer).HasMaxLength(500);
            e.HasIndex(x => x.TimestampUtc);
            e.HasIndex(x => new { x.PageType, x.EntityId });
        });
        b.Entity<SiteSetting>(e =>
        {
            e.Property(x => x.Key).HasMaxLength(100).IsRequired();
            e.Property(x => x.Group).HasMaxLength(50);
            e.HasIndex(x => x.Key).IsUnique();
        });

        // ---------- Content ----------
        b.Entity<Event>(e =>
        {
            e.ToTable("EventMaster");
            e.Property(x => x.EventName).HasMaxLength(200).IsRequired();
            e.Property(x => x.EventNameNepali).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(220).IsRequired();
            e.Property(x => x.Venue).HasMaxLength(300);
            e.Property(x => x.Image).HasMaxLength(500);
            e.Property(x => x.Organizer).HasMaxLength(200);
            e.Property(x => x.ContactInfo).HasMaxLength(300);
            e.HasIndex(x => x.Slug).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => new { x.Status, x.StartDate });
            e.HasOne(x => x.Destination).WithMany().HasForeignKey(x => x.DestinationId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<EventParticipant>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Email).HasMaxLength(256);
            e.Property(x => x.Phone).HasMaxLength(20).IsRequired();
            e.Property(x => x.Country).HasMaxLength(64);
            e.HasOne(x => x.Event).WithMany(ev => ev.Participants).HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Banner>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.TitleNepali).HasMaxLength(200);
            e.Property(x => x.Subtitle).HasMaxLength(300);
            e.Property(x => x.Image).HasMaxLength(500).IsRequired();
            e.Property(x => x.LinkUrl).HasMaxLength(500);
            e.Property(x => x.ButtonText).HasMaxLength(50);
        });
        b.Entity<GalleryAlbum>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.NameNepali).HasMaxLength(200);
            e.Property(x => x.Description).HasMaxLength(1000);
            e.Property(x => x.CoverImage).HasMaxLength(500);
        });
        b.Entity<GalleryItem>(e =>
        {
            e.ToTable("GalleryMaster");
            e.Property(x => x.FilePath).HasMaxLength(500);
            e.Property(x => x.ThumbnailPath).HasMaxLength(500);
            e.Property(x => x.VideoUrl).HasMaxLength(500);
            e.Property(x => x.Caption).HasMaxLength(500);
            e.Property(x => x.CaptionNepali).HasMaxLength(500);
            e.HasIndex(x => new { x.FileType, x.IsPublished });
            e.HasOne(x => x.Album).WithMany(a => a.Items).HasForeignKey(x => x.AlbumId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Destination).WithMany(d => d.Media).HasForeignKey(x => x.DestinationId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Homestay).WithMany(h => h.Media).HasForeignKey(x => x.HomestayId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Event).WithMany().HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<ContentPost>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.Property(x => x.TitleNepali).HasMaxLength(300);
            e.Property(x => x.Slug).HasMaxLength(320).IsRequired();
            e.Property(x => x.Summary).HasMaxLength(1000);
            e.Property(x => x.Image).HasMaxLength(500);
            e.Property(x => x.Author).HasMaxLength(150);
            e.Property(x => x.Tags).HasMaxLength(500);
            e.Property(x => x.MetaTitle).HasMaxLength(200);
            e.Property(x => x.MetaDescription).HasMaxLength(500);
            e.HasIndex(x => x.Slug).IsUnique().HasFilter("[IsDeleted] = 0");
            e.HasIndex(x => new { x.PostType, x.Status, x.PublishedAt });
        });
        b.Entity<DownloadFile>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.Property(x => x.TitleNepali).HasMaxLength(300);
            e.Property(x => x.Category).HasMaxLength(100);
            e.Property(x => x.FilePath).HasMaxLength(500).IsRequired();
            e.Property(x => x.OriginalFileName).HasMaxLength(260);
            e.Property(x => x.ContentType).HasMaxLength(100);
        });
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
        => SaveChangesAsync(acceptAllChangesOnSuccess).GetAwaiter().GetResult();

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken ct = default)
    {
        var pending = ApplyAuditRules();
        var result = await base.SaveChangesAsync(acceptAllChangesOnSuccess, ct);

        if (pending.Count > 0)
        {
            foreach (var (entry, log) in pending)
                log.EntityId ??= entry.Property("Id").CurrentValue?.ToString();
            AuditLogs.AddRange(pending.Select(p => p.Log));
            await base.SaveChangesAsync(acceptAllChangesOnSuccess, ct);
        }
        return result;
    }

    private List<(EntityEntry Entry, AuditLog Log)> ApplyAuditRules()
    {
        var now = DateTime.UtcNow;
        var userId = currentUser.UserId;
        var pending = new List<(EntityEntry, AuditLog)>();

        foreach (var entry in ChangeTracker.Entries<AuditableEntity>().ToList())
        {
            string? action = null;
            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = now;
                    entry.Entity.CreatedBy ??= userId;
                    action = "Create";
                    break;
                case EntityState.Modified:
                    entry.Entity.UpdatedAt = now;
                    entry.Entity.UpdatedBy = userId;
                    entry.Property(x => x.CreatedAt).IsModified = false;
                    entry.Property(x => x.CreatedBy).IsModified = false;
                    action = entry.Property(x => x.IsDeleted).IsModified && entry.Entity.IsDeleted ? "Delete" : "Update";
                    break;
                case EntityState.Deleted:
                    // Convert hard deletes to soft deletes
                    entry.State = EntityState.Modified;
                    entry.Entity.IsDeleted = true;
                    entry.Entity.UpdatedAt = now;
                    entry.Entity.UpdatedBy = userId;
                    action = "Delete";
                    break;
            }
            if (action == null) continue;

            var changes = action == "Delete" ? null : SerializeChanges(entry);
            if (action == "Update" && changes == null) continue; // only noise changed

            pending.Add((entry, new AuditLog
            {
                UserId = userId,
                Username = currentUser.Username,
                IpAddress = currentUser.IpAddress,
                Action = action,
                EntityName = entry.Metadata.ClrType.Name,
                EntityId = entry.State == EntityState.Added ? null : entry.Entity.Id.ToString(),
                Changes = changes,
                TimestampUtc = now
            }));
        }
        return pending;
    }

    private static string? SerializeChanges(EntityEntry entry)
    {
        var changes = new Dictionary<string, object?>();
        foreach (var p in entry.Properties)
        {
            var name = p.Metadata.Name;
            if (SensitiveProperties.Contains(name) || NoiseProperties.Contains(name))
                continue;
            if (entry.State == EntityState.Added)
            {
                if (p.CurrentValue != null) changes[name] = p.CurrentValue;
            }
            else if (p.IsModified && !Equals(p.OriginalValue, p.CurrentValue))
            {
                changes[name] = new { From = p.OriginalValue, To = p.CurrentValue };
            }
        }
        if (changes.Count == 0) return null;
        var json = JsonSerializer.Serialize(changes);
        return json.Length > 8000 ? json[..8000] : json;
    }
}
