using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IHomestayService
{
    Task<PagedResult<HomestayListItem>> ListAsync(HomestayQuery q, bool publicOnly, CancellationToken ct = default);
    Task<PagedResult<HomestayListItem>> ListMineAsync(PageQuery q, CancellationToken ct = default);
    Task<HomestayDetail> GetAsync(string idOrSlug, bool publicView, CancellationToken ct = default);
    Task<HomestayDetail> CreateAsync(HomestayRequest req, CancellationToken ct = default);
    Task<HomestayDetail> UpdateAsync(int id, HomestayRequest req, CancellationToken ct = default);
    Task DecideAsync(int id, HomestayDecisionRequest req, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<RoomDto>> GetRoomsAsync(int homestayId, bool publicView, CancellationToken ct = default);
    Task<RoomDto> SaveRoomAsync(int homestayId, int? roomId, RoomRequest req, CancellationToken ct = default);
    Task DeleteRoomAsync(int homestayId, int roomId, CancellationToken ct = default);

    Task<IReadOnlyList<RoomAvailability>> GetAvailabilityAsync(int homestayId, DateOnly from, DateOnly to, CancellationToken ct = default);

    /// <summary>Throws unless the current user owns the homestay or has the given staff permission.</summary>
    Task<Homestay> LoadForManagementAsync(int id, string staffPermission, CancellationToken ct = default);
}

/// <summary>Homestay Registration (Module 2) and Homestay Booking Workflow steps a–d.</summary>
public class HomestayService(
    TourismDbContext db,
    ICurrentUser currentUser,
    IHtmlSanitizerService sanitizer,
    INotificationService notifications,
    IEmailQueue email,
    ILogger<HomestayService> logger) : IHomestayService
{
    /// <summary>Booking statuses that occupy a room (dates are "locked").</summary>
    public static readonly BookingStatus[] BlockingStatuses = [BookingStatus.Confirmed, BookingStatus.CheckedIn];

    public async Task<PagedResult<HomestayListItem>> ListAsync(HomestayQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = db.Homestays.AsNoTracking();
        if (publicOnly) query = query.Where(h => h.Status == HomestayStatus.Approved);
        else if (q.Status.HasValue) query = query.Where(h => h.Status == q.Status);

        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = q.Search.Trim();
            query = query.Where(h => h.PropertyName.Contains(s) || (h.PropertyNameNepali != null && h.PropertyNameNepali.Contains(s)) ||
                                     h.OwnerName.Contains(s) || h.Address.Contains(s));
        }
        if (!string.IsNullOrWhiteSpace(q.Location)) query = query.Where(h => h.Address.Contains(q.Location) || h.PropertyName.Contains(q.Location));
        if (q.Ward.HasValue) query = query.Where(h => h.MunicipalityWard == q.Ward);
        if (q.MinRating.HasValue) query = query.Where(h => h.AverageRating >= q.MinRating);
        if (q.Featured.HasValue) query = query.Where(h => h.IsFeatured == q.Featured);
        if (!string.IsNullOrWhiteSpace(q.Facilities))
            foreach (var f in q.Facilities.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                query = query.Where(h => h.Facilities != null && h.Facilities.Contains(f));

        // Room-level filters: price range, capacity, availability for dates
        var hasRoomFilter = q.MinPrice.HasValue || q.MaxPrice.HasValue || q.Guests.HasValue || (q.CheckIn.HasValue && q.CheckOut.HasValue);
        if (hasRoomFilter)
        {
            var rooms = db.Rooms.Where(r => r.Status == RoomStatus.Available);
            if (q.MinPrice.HasValue) rooms = rooms.Where(r => r.Price >= q.MinPrice);
            if (q.MaxPrice.HasValue) rooms = rooms.Where(r => r.Price <= q.MaxPrice);
            if (q.Guests.HasValue) rooms = rooms.Where(r => r.Capacity >= q.Guests);
            if (q.CheckIn is DateOnly ci && q.CheckOut is DateOnly co && co > ci)
                rooms = rooms.Where(r => !db.Bookings.Any(b => b.RoomId == r.Id && BlockingStatuses.Contains(b.BookingStatus) &&
                                                               b.CheckIn < co && b.CheckOut > ci));
            query = query.Where(h => rooms.Any(r => r.HomestayId == h.Id));
        }

        var projected = query.Select(h => new
        {
            h,
            MinPrice = h.Rooms.Where(r => !r.IsDeleted && r.Status == RoomStatus.Available).Min(r => (decimal?)r.Price),
            RoomCount = h.Rooms.Count(r => !r.IsDeleted),
            MaxCapacity = h.Rooms.Where(r => !r.IsDeleted).Max(r => (int?)r.Capacity) ?? 0
        });

        projected = q.Sort?.ToLowerInvariant() switch
        {
            "price" => projected.OrderBy(x => x.MinPrice),
            "price_desc" => projected.OrderByDescending(x => x.MinPrice),
            "newest" => projected.OrderByDescending(x => x.h.CreatedAt),
            "name" => projected.OrderBy(x => x.h.PropertyName),
            _ => projected.OrderByDescending(x => x.h.IsFeatured).ThenByDescending(x => x.h.AverageRating).ThenBy(x => x.h.PropertyName)
        };

        var page = await projected.ToPagedAsync(q, ct);
        return new PagedResult<HomestayListItem>
        {
            Page = page.Page,
            PageSize = page.PageSize,
            TotalCount = page.TotalCount,
            Items = page.Items.Select(x => ToListItem(x.h, x.MinPrice, x.RoomCount, x.MaxCapacity)).ToList()
        };
    }

    public async Task<PagedResult<HomestayListItem>> ListMineAsync(PageQuery q, CancellationToken ct = default)
    {
        var userId = currentUser.UserId ?? throw new AppException("Not authenticated.", 401);
        var page = await db.Homestays.AsNoTracking().Where(h => h.OwnerUserId == userId)
            .OrderBy(h => h.PropertyName)
            .Select(h => new
            {
                h,
                MinPrice = h.Rooms.Where(r => !r.IsDeleted).Min(r => (decimal?)r.Price),
                RoomCount = h.Rooms.Count(r => !r.IsDeleted),
                MaxCapacity = h.Rooms.Where(r => !r.IsDeleted).Max(r => (int?)r.Capacity) ?? 0
            })
            .ToPagedAsync(q, ct);
        return new PagedResult<HomestayListItem>
        {
            Page = page.Page,
            PageSize = page.PageSize,
            TotalCount = page.TotalCount,
            Items = page.Items.Select(x => ToListItem(x.h, x.MinPrice, x.RoomCount, x.MaxCapacity)).ToList()
        };
    }

    public async Task<HomestayDetail> GetAsync(string idOrSlug, bool publicView, CancellationToken ct = default)
    {
        var query = db.Homestays
            .Include(h => h.Rooms)
            .Include(h => h.Media.Where(m => m.IsPublished));
        var h = int.TryParse(idOrSlug, out var id)
            ? await query.FirstOrDefaultAsync(x => x.Id == id, ct)
            : await query.FirstOrDefaultAsync(x => x.Slug == idOrSlug, ct);
        if (h == null) throw new NotFoundException("Homestay", idOrSlug);

        var canManage = h.OwnerUserId == currentUser.UserId && currentUser.UserId != null || currentUser.HasPermission(Permissions.ManageHomestays) || currentUser.HasPermission(Permissions.ApproveHomestays);
        if (h.Status != HomestayStatus.Approved && !canManage)
            throw new NotFoundException("Homestay", idOrSlug);

        if (publicView && h.Status == HomestayStatus.Approved)
        {
            h.ViewCount++;
            await db.SaveChangesAsync(ct);
        }
        return await ToDetailAsync(h, includeInternal: canManage, ct);
    }

    public async Task<HomestayDetail> CreateAsync(HomestayRequest req, CancellationToken ct = default)
    {
        var isStaff = currentUser.HasPermission(Permissions.ManageHomestays);
        var isOwner = currentUser.IsInRole(Roles.HomestayOwner);
        if (!isStaff && !isOwner)
        {
            logger.LogWarning("User {UserId} tried to register a homestay without permission", currentUser.UserId);
            throw new ForbiddenException("Only homestay owners or municipality staff can register homestays.");
        }

        var h = new Homestay
        {
            Slug = await Slug.UniqueAsync(req.PropertyName, s => db.Homestays.IgnoreQueryFilters().AnyAsync(x => x.Slug == s, ct)),
            Status = HomestayStatus.PendingApproval
        };
        await MapAsync(req, h, isStaff, ct);
        if (!isStaff) h.OwnerUserId = currentUser.UserId;
        db.Homestays.Add(h);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Homestay {HomestayId} '{PropertyName}' registered by user {UserId} (staff: {IsStaff}); pending approval",
            h.Id, h.PropertyName, currentUser.UserId, isStaff);

        await notifications.NotifyPermissionHoldersAsync(Permissions.ApproveHomestays, "New homestay awaiting verification",
            $"'{h.PropertyName}' by {h.OwnerName} was registered and needs verification.", NotificationType.Homestay, $"/admin/homestays/{h.Id}", ct);
        await db.SaveChangesAsync(ct);
        return await ToDetailAsync(h, true, ct);
    }

    public async Task<HomestayDetail> UpdateAsync(int id, HomestayRequest req, CancellationToken ct = default)
    {
        var h = await LoadForManagementAsync(id, Permissions.ManageHomestays, ct);
        var isStaff = currentUser.HasPermission(Permissions.ManageHomestays);
        await MapAsync(req, h, isStaff, ct);

        // A rejected listing that the owner corrects goes back for verification
        var resubmitted = false;
        if (!isStaff && h.Status == HomestayStatus.Rejected)
        {
            h.Status = HomestayStatus.PendingApproval;
            resubmitted = true;
            await notifications.NotifyPermissionHoldersAsync(Permissions.ApproveHomestays, "Homestay resubmitted",
                $"'{h.PropertyName}' was corrected and resubmitted for verification.", NotificationType.Homestay, $"/admin/homestays/{h.Id}", ct);
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Homestay {HomestayId} updated by user {UserId}{Resubmitted}",
            h.Id, currentUser.UserId, resubmitted ? " and resubmitted for verification" : "");
        await db.Entry(h).Collection(x => x.Rooms).LoadAsync(ct);
        await db.Entry(h).Collection(x => x.Media).LoadAsync(ct);
        return await ToDetailAsync(h, true, ct);
    }

    /// <summary>Municipality verification &amp; approval (workflow step b).</summary>
    public async Task DecideAsync(int id, HomestayDecisionRequest req, CancellationToken ct = default)
    {
        var h = await db.Homestays.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Homestay", id);
        if (req.Status == HomestayStatus.PendingApproval)
            throw new ValidationException(nameof(req.Status), "Choose Approved, Rejected or Suspended.");
        if (req.Status is HomestayStatus.Rejected or HomestayStatus.Suspended && string.IsNullOrWhiteSpace(req.Remarks))
            throw new ValidationException(nameof(req.Remarks), "Remarks are required when rejecting or suspending.");

        var previousStatus = h.Status;
        h.Status = req.Status;
        h.VerificationRemarks = req.Remarks;
        if (req.Status == HomestayStatus.Approved)
        {
            h.ApprovedBy = currentUser.UserId;
            h.ApprovedAt = DateTime.UtcNow;
        }

        var message = req.Status switch
        {
            HomestayStatus.Approved => $"Your homestay '{h.PropertyName}' has been verified and is now published on the tourism portal.",
            HomestayStatus.Rejected => $"Your homestay '{h.PropertyName}' was returned for correction. Remarks: {req.Remarks}",
            _ => $"Your homestay '{h.PropertyName}' has been suspended. Remarks: {req.Remarks}"
        };
        if (h.OwnerUserId is int ownerId)
            notifications.Notify(ownerId, $"Homestay {req.Status}", message, NotificationType.Homestay, $"/owner/homestays/{h.Id}");
        email.Enqueue(h.Email, $"Homestay listing {req.Status}", EmailTemplates.Wrap($"Homestay {req.Status}", $"<p>{System.Net.WebUtility.HtmlEncode(message)}</p>"));
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Homestay {HomestayId} status changed {PreviousStatus} -> {Status} by user {UserId}",
            h.Id, previousStatus, req.Status, currentUser.UserId);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var h = await LoadForManagementAsync(id, Permissions.ManageHomestays, ct);
        var hasActive = await db.Bookings.AnyAsync(b => b.HomestayId == id &&
            (b.BookingStatus == BookingStatus.Pending || BlockingStatuses.Contains(b.BookingStatus)) && b.CheckOut >= DateOnly.FromDateTime(DateTime.UtcNow), ct);
        if (hasActive)
        {
            logger.LogWarning("Delete of homestay {HomestayId} blocked: active or upcoming bookings (user {UserId})", id, currentUser.UserId);
            throw new ConflictException("The homestay has active or upcoming bookings and cannot be deleted. Suspend it instead.");
        }
        db.Homestays.Remove(h);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Homestay {HomestayId} deleted by user {UserId}", id, currentUser.UserId);
    }

    // ---------------- Rooms ----------------

    public async Task<IReadOnlyList<RoomDto>> GetRoomsAsync(int homestayId, bool publicView, CancellationToken ct = default)
    {
        var h = await db.Homestays.AsNoTracking().FirstOrDefaultAsync(x => x.Id == homestayId, ct) ?? throw new NotFoundException("Homestay", homestayId);
        if (publicView && h.Status != HomestayStatus.Approved) throw new NotFoundException("Homestay", homestayId);
        var rooms = await db.Rooms.AsNoTracking().Where(r => r.HomestayId == homestayId).OrderBy(r => r.Price).ToListAsync(ct);
        return rooms.Select(ToRoomDto).ToList();
    }

    public async Task<RoomDto> SaveRoomAsync(int homestayId, int? roomId, RoomRequest req, CancellationToken ct = default)
    {
        await LoadForManagementAsync(homestayId, Permissions.ManageHomestays, ct);
        Room room;
        var isNew = roomId is null;
        if (roomId is int rid)
        {
            room = await db.Rooms.FirstOrDefaultAsync(r => r.Id == rid && r.HomestayId == homestayId, ct) ?? throw new NotFoundException("Room", rid);
        }
        else
        {
            room = new Room { HomestayId = homestayId };
            db.Rooms.Add(room);
        }
        room.RoomName = req.RoomName.Trim();
        room.RoomType = req.RoomType.Trim();
        room.Capacity = req.Capacity;
        room.Price = req.Price;
        room.Facilities = JoinList(req.Facilities);
        room.Description = sanitizer.Sanitize(req.Description);
        room.Image = req.Image;
        room.Status = req.Status;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Room {RoomId} {Action} in homestay {HomestayId} by user {UserId}",
            room.Id, isNew ? "created" : "updated", homestayId, currentUser.UserId);
        return ToRoomDto(room);
    }

    public async Task DeleteRoomAsync(int homestayId, int roomId, CancellationToken ct = default)
    {
        await LoadForManagementAsync(homestayId, Permissions.ManageHomestays, ct);
        var room = await db.Rooms.FirstOrDefaultAsync(r => r.Id == roomId && r.HomestayId == homestayId, ct) ?? throw new NotFoundException("Room", roomId);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (await db.Bookings.AnyAsync(b => b.RoomId == roomId && b.CheckOut >= today &&
                (b.BookingStatus == BookingStatus.Pending || BlockingStatuses.Contains(b.BookingStatus)), ct))
        {
            logger.LogWarning("Delete of room {RoomId} blocked: upcoming bookings (user {UserId})", roomId, currentUser.UserId);
            throw new ConflictException("The room has upcoming bookings. Mark it unavailable instead.");
        }
        db.Rooms.Remove(room);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Room {RoomId} deleted from homestay {HomestayId} by user {UserId}", roomId, homestayId, currentUser.UserId);
    }

    /// <summary>Availability calendar data for each room.</summary>
    public async Task<IReadOnlyList<RoomAvailability>> GetAvailabilityAsync(int homestayId, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        if (to <= from) throw new ValidationException("to", "'to' must be after 'from'.");
        if (to.DayNumber - from.DayNumber > 366) throw new ValidationException("to", "Range may not exceed one year.");

        var h = await db.Homestays.AsNoTracking().FirstOrDefaultAsync(x => x.Id == homestayId, ct) ?? throw new NotFoundException("Homestay", homestayId);
        var canManage = (h.OwnerUserId != null && h.OwnerUserId == currentUser.UserId) || currentUser.HasPermission(Permissions.ManageBookings);
        if (h.Status != HomestayStatus.Approved && !canManage) throw new NotFoundException("Homestay", homestayId);

        var rooms = await db.Rooms.AsNoTracking().Where(r => r.HomestayId == homestayId).OrderBy(r => r.Price).ToListAsync(ct);
        var bookings = await db.Bookings.AsNoTracking()
            .Where(b => b.HomestayId == homestayId && b.CheckIn < to && b.CheckOut > from &&
                        (BlockingStatuses.Contains(b.BookingStatus) || (canManage && b.BookingStatus == BookingStatus.Pending)))
            .Select(b => new { b.Id, b.RoomId, b.CheckIn, b.CheckOut, b.BookingStatus })
            .ToListAsync(ct);

        return rooms.Select(r =>
        {
            var ranges = bookings.Where(b => b.RoomId == r.Id).OrderBy(b => b.CheckIn)
                .Select(b => new BookedRange(canManage ? b.Id : null, b.CheckIn, b.CheckOut, b.BookingStatus)).ToList();
            var free = r.Status == RoomStatus.Available && !ranges.Any(b => BlockingStatuses.Contains(b.Status));
            return new RoomAvailability(r.Id, r.RoomName, r.RoomType, r.Capacity, r.Price, r.Status, free, ranges);
        }).ToList();
    }

    public async Task<Homestay> LoadForManagementAsync(int id, string staffPermission, CancellationToken ct = default)
    {
        var h = await db.Homestays.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Homestay", id);
        var isOwner = h.OwnerUserId != null && h.OwnerUserId == currentUser.UserId;
        if (!isOwner && !currentUser.HasPermission(staffPermission))
        {
            logger.LogWarning("User {UserId} tried to manage homestay {HomestayId} without permission", currentUser.UserId, id);
            throw new ForbiddenException("You can only manage your own homestay.");
        }
        return h;
    }

    // ---------------- mapping ----------------

    private async Task MapAsync(HomestayRequest r, Homestay h, bool isStaff, CancellationToken ct)
    {
        h.PropertyName = r.PropertyName.Trim();
        h.PropertyNameNepali = r.PropertyNameNepali?.Trim();
        h.OwnerName = r.OwnerName.Trim();
        h.ContactNo = r.ContactNo.Trim();
        h.Email = r.Email?.Trim().ToLowerInvariant();
        h.Address = r.Address.Trim();
        h.MunicipalityWard = r.MunicipalityWard;
        h.Description = sanitizer.Sanitize(r.Description);
        h.DescriptionNepali = sanitizer.Sanitize(r.DescriptionNepali);
        h.Facilities = JoinList(r.Facilities);
        h.HouseRules = sanitizer.Sanitize(r.HouseRules);
        h.RegistrationNumber = r.RegistrationNumber;
        h.OwnershipDocument = r.OwnershipDocument;
        h.Latitude = r.Latitude;
        h.Longitude = r.Longitude;
        h.CoverImage = r.CoverImage;

        if (isStaff)
        {
            h.IsFeatured = r.IsFeatured;
            if (r.OwnerUserId is int ownerId && ownerId != h.OwnerUserId)
            {
                var ok = await db.Users.AnyAsync(u => u.Id == ownerId && u.Role.Name == Roles.HomestayOwner, ct);
                if (!ok) throw new ValidationException(nameof(r.OwnerUserId), "The selected user is not a Homestay Owner.");
                h.OwnerUserId = ownerId;
            }
        }
    }

    private static string? JoinList(List<string>? items) =>
        items is { Count: > 0 }
            ? string.Join(',', items.Select(i => i.Trim().Replace(",", " ")).Where(i => i.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase))
            : null;

    internal static IReadOnlyList<string> SplitList(string? s) =>
        string.IsNullOrWhiteSpace(s) ? [] : s.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static HomestayListItem ToListItem(Homestay h, decimal? minPrice, int roomCount, int maxCapacity) =>
        new(h.Id, h.PropertyName, h.PropertyNameNepali, h.Slug, h.OwnerName, h.Address, h.MunicipalityWard, h.CoverImage,
            SplitList(h.Facilities), minPrice, roomCount, maxCapacity, h.AverageRating, h.ReviewCount, h.Latitude, h.Longitude,
            h.IsFeatured, h.Status, h.CreatedAt);

    internal static RoomDto ToRoomDto(Room r) =>
        new(r.Id, r.HomestayId, r.RoomName, r.RoomType, r.Capacity, r.Price, SplitList(r.Facilities), r.Description, r.Image, r.Status);

    private async Task<HomestayDetail> ToDetailAsync(Homestay h, bool includeInternal, CancellationToken ct)
    {
        var reviews = await db.Reviews.AsNoTracking()
            .Where(r => r.HomestayId == h.Id && r.Status == ReviewStatus.Approved)
            .OrderByDescending(r => r.CreatedAt).Take(10)
            .Select(r => new ReviewDto(r.Id, r.HomestayId, null, r.ReviewerName, r.Rating, r.Title, r.Comment, r.Status, r.OwnerResponse, r.CreatedAt))
            .ToListAsync(ct);
        var breakdown = await db.Reviews.AsNoTracking()
            .Where(r => r.HomestayId == h.Id && r.Status == ReviewStatus.Approved)
            .GroupBy(r => r.Rating).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        for (var i = 1; i <= 5; i++) breakdown.TryAdd(i, 0);

        var rooms = h.Rooms.Where(r => !r.IsDeleted && (includeInternal || r.Status == RoomStatus.Available)).OrderBy(r => r.Price).ToList();
        var media = h.Media.Where(m => m.IsPublished && !m.IsDeleted).OrderBy(m => m.DisplayOrder).ToList();

        return new HomestayDetail(h.Id, h.PropertyName, h.PropertyNameNepali, h.Slug, h.OwnerUserId, h.OwnerName,
            h.ContactNo, h.Email, h.Address, h.MunicipalityWard, h.Description, h.DescriptionNepali,
            SplitList(h.Facilities), h.HouseRules, includeInternal ? h.RegistrationNumber : null, h.Latitude, h.Longitude,
            h.CoverImage, h.IsFeatured, h.Status, includeInternal ? h.VerificationRemarks : null, h.ApprovedAt,
            h.AverageRating, h.ReviewCount, h.ViewCount, rooms.Count > 0 ? rooms.Min(r => r.Price) : null,
            rooms.Select(ToRoomDto).ToList(),
            media.Where(m => m.FileType == MediaType.Photo).Select(GalleryService.ToMediaDto).ToList(),
            media.Where(m => m.FileType == MediaType.Video).Select(GalleryService.ToMediaDto).ToList(),
            reviews, breakdown.OrderByDescending(kv => kv.Key).ToDictionary(kv => kv.Key, kv => kv.Value), h.CreatedAt);
    }
}