using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IDestinationService
{
    Task<PagedResult<DestinationListItem>> ListAsync(DestinationQuery q, bool publicOnly, CancellationToken ct = default);
    Task<DestinationDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default);
    Task<DestinationDetail> CreateAsync(DestinationRequest req, CancellationToken ct = default);
    Task<DestinationDetail> UpdateAsync(int id, DestinationRequest req, CancellationToken ct = default);
    Task SubmitAsync(int id, CancellationToken ct = default);
    Task ReviewAsync(int id, ReviewDecisionRequest req, CancellationToken ct = default);
    Task ArchiveAsync(int id, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);
}

/// <summary>Tourism Information Flow: Add → Upload media → Review &amp; Approve → Publish (Chapter 11).</summary>
public class DestinationService(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IHtmlSanitizerService sanitizer,
    INotificationService notifications,
    IConfiguration config,
    ILogger<DestinationService> logger) : IDestinationService
{
    private IRepository<TourismDestination> Repo => uow.Repo<TourismDestination>();

    public async Task<PagedResult<DestinationListItem>> ListAsync(DestinationQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = Repo.QueryNoTracking();
        if (publicOnly) query = query.Where(d => d.Status == ContentStatus.Published);
        else if (q.Status.HasValue) query = query.Where(d => d.Status == q.Status);

        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = q.Search.Trim();
            query = query.Where(d => d.NameEnglish.Contains(s) || (d.NameNepali != null && d.NameNepali.Contains(s)) ||
                                     (d.ShortDescription != null && d.ShortDescription.Contains(s)) ||
                                     (d.Address != null && d.Address.Contains(s)));
        }
        if (q.Category.HasValue) query = query.Where(d => d.Category == q.Category);
        if (q.Featured.HasValue) query = query.Where(d => d.IsFeatured == q.Featured);
        if (q.WardNo.HasValue) query = query.Where(d => d.WardNo == q.WardNo);

        query = q.Sort?.ToLowerInvariant() switch
        {
            "popular" => query.OrderByDescending(d => d.ViewCount),
            "newest" => query.OrderByDescending(d => d.CreatedAt),
            _ => query.OrderByDescending(d => d.IsFeatured).ThenBy(d => d.NameEnglish)
        };

        return await query.Select(d => new DestinationListItem(d.Id, d.NameEnglish, d.NameNepali, d.Slug, d.Category,
                d.ShortDescription, d.CoverImage, d.Latitude, d.Longitude, d.Address, d.IsFeatured, d.ViewCount, d.Status, d.CreatedAt))
            .ToPagedAsync(q, ct);
    }

    public async Task<DestinationDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default)
    {
        var query = Repo.Query().Include(d => d.Media.Where(m => m.IsPublished && !m.IsDeleted));
        var d = int.TryParse(idOrSlug, out var id)
            ? await query.FirstOrDefaultAsync(x => x.Id == id, ct)
            : await query.FirstOrDefaultAsync(x => x.Slug == idOrSlug, ct);
        if (d == null || (publicOnly && d.Status != ContentStatus.Published))
            throw new NotFoundException("Destination", idOrSlug);

        if (publicOnly)
        {
            d.ViewCount++;
            await uow.SaveChangesAsync(ct);
        }
        return await ToDetailAsync(d, ct);
    }

    public async Task<DestinationDetail> CreateAsync(DestinationRequest req, CancellationToken ct = default)
    {
        var d = new TourismDestination
        {
            Slug = await Slug.UniqueAsync(req.NameEnglish, s => Repo.QueryIncludingDeleted().AnyAsync(x => x.Slug == s, ct))
        };
        Map(req, d);
        d.Status = req.SubmitForApproval ? ContentStatus.PendingApproval : ContentStatus.Draft;
        Repo.Add(d);
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} '{Name}' created by user {UserId} with status {Status}",
            d.Id, d.NameEnglish, currentUser.UserId, d.Status);
        if (d.Status == ContentStatus.PendingApproval) await NotifyApproversAsync(d, ct);
        return await ToDetailAsync(d, ct);
    }

    public async Task<DestinationDetail> UpdateAsync(int id, DestinationRequest req, CancellationToken ct = default)
    {
        var d = await Repo.Query().Include(x => x.Media).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Destination", id);
        var canApprove = currentUser.HasPermission(Permissions.ApproveContent);
        var previousStatus = d.Status;
        Map(req, d);

        // Edits by non-approvers to published content go back through review
        if (!canApprove && d.Status == ContentStatus.Published)
            d.Status = ContentStatus.PendingApproval;
        else if (req.SubmitForApproval && d.Status is ContentStatus.Draft or ContentStatus.Rejected)
            d.Status = ContentStatus.PendingApproval;

        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} updated by user {UserId} (status {PreviousStatus} -> {Status})",
            id, currentUser.UserId, previousStatus, d.Status);
        if (d.Status == ContentStatus.PendingApproval) await NotifyApproversAsync(d, ct);
        return await ToDetailAsync(d, ct);
    }

    public async Task SubmitAsync(int id, CancellationToken ct = default)
    {
        var d = await Repo.GetByIdAsync(id, ct) ?? throw new NotFoundException("Destination", id);
        if (d.Status is not (ContentStatus.Draft or ContentStatus.Rejected or ContentStatus.Archived))
            throw new AppException($"A destination in status '{d.Status}' cannot be submitted.");
        d.Status = ContentStatus.PendingApproval;
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} submitted for approval by user {UserId}", id, currentUser.UserId);
        await NotifyApproversAsync(d, ct);
    }

    public async Task ReviewAsync(int id, ReviewDecisionRequest req, CancellationToken ct = default)
    {
        var d = await Repo.GetByIdAsync(id, ct) ?? throw new NotFoundException("Destination", id);
        if (d.Status is ContentStatus.Published && req.Approve)
        {
            logger.LogInformation("Destination {DestinationId} is already published; approve request by user {UserId} ignored", id, currentUser.UserId);
            return;
        }
        if (!req.Approve && string.IsNullOrWhiteSpace(req.Remarks))
            throw new ValidationException(nameof(req.Remarks), "Remarks are required when rejecting.");

        d.Status = req.Approve ? ContentStatus.Published : ContentStatus.Rejected;
        d.ReviewRemarks = req.Remarks;
        if (req.Approve)
        {
            d.ApprovedBy = currentUser.UserId;
            d.ApprovedAt = DateTime.UtcNow;
        }
        if (d.CreatedBy is int author && author != currentUser.UserId)
            notifications.Notify(author, $"Destination {(req.Approve ? "published" : "rejected")}",
                $"'{d.NameEnglish}' was {(req.Approve ? "approved and published" : "rejected")}. {req.Remarks}", NotificationType.Info,
                $"/admin/destinations/{d.Id}");
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} {Decision} by user {UserId}", id, req.Approve ? "approved and published" : "rejected", currentUser.UserId);
    }

    public async Task ArchiveAsync(int id, CancellationToken ct = default)
    {
        var d = await Repo.GetByIdAsync(id, ct) ?? throw new NotFoundException("Destination", id);
        d.Status = ContentStatus.Archived;
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} archived by user {UserId}", id, currentUser.UserId);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var d = await Repo.GetByIdAsync(id, ct) ?? throw new NotFoundException("Destination", id);
        Repo.Remove(d);
        await uow.SaveChangesAsync(ct);
        logger.LogInformation("Destination {DestinationId} deleted by user {UserId}", id, currentUser.UserId);
    }

    // ------------------------------------------------------------------

    private void Map(DestinationRequest r, TourismDestination d)
    {
        d.NameEnglish = r.NameEnglish.Trim();
        d.NameNepali = r.NameNepali?.Trim();
        d.Category = r.Category;
        d.ShortDescription = r.ShortDescription;
        d.Description = sanitizer.Sanitize(r.Description);
        d.DescriptionNepali = sanitizer.Sanitize(r.DescriptionNepali);
        d.History = sanitizer.Sanitize(r.History);
        d.ReligiousImportance = sanitizer.Sanitize(r.ReligiousImportance);
        d.CulturalSignificance = sanitizer.Sanitize(r.CulturalSignificance);
        d.Transportation = sanitizer.Sanitize(r.Transportation);
        d.ContactDetails = sanitizer.Sanitize(r.ContactDetails);
        d.OpeningHours = r.OpeningHours;
        d.EntryFee = r.EntryFee;
        d.Latitude = r.Latitude;
        d.Longitude = r.Longitude;
        d.Address = r.Address;
        d.WardNo = r.WardNo;
        d.CoverImage = r.CoverImage;
        d.IsFeatured = r.IsFeatured;
        d.MetaTitle = r.MetaTitle;
        d.MetaDescription = r.MetaDescription;
    }

    private async Task NotifyApproversAsync(TourismDestination d, CancellationToken ct)
    {
        await notifications.NotifyPermissionHoldersAsync(Permissions.ApproveContent, "Destination awaiting approval",
            $"'{d.NameEnglish}' was submitted for review.", NotificationType.Info, $"/admin/destinations/{d.Id}", ct);
        await uow.SaveChangesAsync(ct);
    }

    private async Task<DestinationDetail> ToDetailAsync(TourismDestination d, CancellationToken ct)
    {
        var nearbyAttractions = new List<NearbyItem>();
        var nearbyHomestays = new List<NearbyItem>();
        if (d.Latitude is decimal lat && d.Longitude is decimal lng)
        {
            const double radius = 15;
            var box = Geo.BoundingBox(lat, lng, radius);
            var attractions = await Repo.QueryNoTracking()
                .Where(x => x.Id != d.Id && x.Status == ContentStatus.Published && x.Latitude != null && x.Longitude != null &&
                            x.Latitude >= box.MinLat && x.Latitude <= box.MaxLat && x.Longitude >= box.MinLng && x.Longitude <= box.MaxLng)
                .Select(x => new { x.Id, x.NameEnglish, x.Slug, x.CoverImage, Lat = x.Latitude!.Value, Lng = x.Longitude!.Value })
                .ToListAsync(ct);
            nearbyAttractions = attractions
                .Select(x => new NearbyItem(x.Id, x.NameEnglish, x.Slug, "destination", x.CoverImage, x.Lat, x.Lng, Geo.DistanceKm(lat, lng, x.Lat, x.Lng)))
                .Where(x => x.DistanceKm <= radius).OrderBy(x => x.DistanceKm).Take(6).ToList();

            var homestays = await uow.Repo<Homestay>().QueryNoTracking()
                .Where(h => h.Status == HomestayStatus.Approved && h.Latitude != null && h.Longitude != null &&
                            h.Latitude >= box.MinLat && h.Latitude <= box.MaxLat && h.Longitude >= box.MinLng && h.Longitude <= box.MaxLng)
                .Select(h => new { h.Id, h.PropertyName, h.Slug, h.CoverImage, Lat = h.Latitude!.Value, Lng = h.Longitude!.Value })
                .ToListAsync(ct);
            nearbyHomestays = homestays
                .Select(x => new NearbyItem(x.Id, x.PropertyName, x.Slug, "homestay", x.CoverImage, x.Lat, x.Lng, Geo.DistanceKm(lat, lng, x.Lat, x.Lng)))
                .Where(x => x.DistanceKm <= radius).OrderBy(x => x.DistanceKm).Take(6).ToList();
        }

        var today = DateTime.UtcNow.Date;
        var events = await uow.Repo<Event>().QueryNoTracking()
            .Where(e => e.DestinationId == d.Id && e.Status == ContentStatus.Published && (e.EndDate ?? e.StartDate) >= today)
            .OrderBy(e => e.StartDate).Take(5)
            .Select(EventService.ListProjection)
            .ToListAsync(ct);

        var media = d.Media.Where(m => m.IsPublished && !m.IsDeleted).OrderBy(m => m.DisplayOrder).ToList();
        var baseUrl = config["App:FrontendBaseUrl"]?.TrimEnd('/') ?? "";

        return new DestinationDetail(d.Id, d.NameEnglish, d.NameNepali, d.Slug, d.Category, d.ShortDescription,
            d.Description, d.DescriptionNepali, d.History, d.ReligiousImportance, d.CulturalSignificance,
            d.Transportation, d.ContactDetails, d.OpeningHours, d.EntryFee, d.Latitude, d.Longitude, d.Address, d.WardNo,
            d.CoverImage, d.IsFeatured, d.ViewCount, d.Status, d.ReviewRemarks, d.MetaTitle, d.MetaDescription,
            d.CreatedAt, d.UpdatedAt,
            media.Where(m => m.FileType == MediaType.Photo).Select(GalleryService.ToMediaDto).ToList(),
            media.Where(m => m.FileType == MediaType.Video).Select(GalleryService.ToMediaDto).ToList(),
            nearbyAttractions, nearbyHomestays, events,
            $"{baseUrl}/destinations/{d.Slug}");
    }
}