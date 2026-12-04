using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IReviewService
{
    Task<ReviewDto> CreateAsync(CreateReviewRequest req, CancellationToken ct = default);
    Task<PagedResult<ReviewDto>> ListPublicAsync(int homestayId, PageQuery q, CancellationToken ct = default);
    Task<PagedResult<ReviewDto>> ListForModerationAsync(ReviewQuery q, CancellationToken ct = default);
    Task ModerateAsync(int id, ReviewStatus status, CancellationToken ct = default);
    Task RespondAsync(int id, string response, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);
}

/// <summary>Review Management (Module 5): verified-stay reviews with moderation.</summary>
public class ReviewService(
    TourismDbContext db,
    ICurrentUser currentUser,
    INotificationService notifications,
    ILogger<ReviewService> logger) : IReviewService
{
    public async Task<ReviewDto> CreateAsync(CreateReviewRequest req, CancellationToken ct = default)
    {
        var b = await db.Bookings.Include(x => x.Homestay).FirstOrDefaultAsync(x => x.BookingNumber == req.BookingNumber.Trim(), ct);
        var authorised = b != null &&
                         ((b.TouristUserId != null && b.TouristUserId == currentUser.UserId) ||
                          (!string.IsNullOrEmpty(req.AccessCode) && string.Equals(b.AccessCode, req.AccessCode.Trim(), StringComparison.OrdinalIgnoreCase)));
        if (b == null || !authorised)
        {
            // Never log the access code – only the booking number and caller IP
            logger.LogWarning("Review rejected: booking {BookingNumber} not found or not authorised (from {Ip})", req.BookingNumber.Trim(), currentUser.IpAddress);
            throw new NotFoundException("Booking", req.BookingNumber);
        }
        if (b.BookingStatus != BookingStatus.Completed)
            throw new AppException("You can review a homestay only after completing your stay.");
        if (await db.Reviews.AnyAsync(r => r.BookingId == b.Id, ct))
            throw new ConflictException("A review has already been submitted for this booking.");

        var review = new Review
        {
            HomestayId = b.HomestayId,
            BookingId = b.Id,
            UserId = currentUser.UserId,
            ReviewerName = b.GuestName,
            Rating = req.Rating,
            Title = req.Title?.Trim(),
            Comment = req.Comment?.Trim(),
            Status = ReviewStatus.Pending
        };
        db.Reviews.Add(review);
        await notifications.NotifyPermissionHoldersAsync(Permissions.ModerateReviews, "New review awaiting moderation",
            $"{review.ReviewerName} rated {b.Homestay.PropertyName} {review.Rating}/5.", NotificationType.Review, "/admin/reviews", ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Review {ReviewId} submitted for homestay {HomestayId} (booking {BookingNumber}, rating {Rating}); pending moderation",
            review.Id, review.HomestayId, b.BookingNumber, review.Rating);
        return ToDto(review, b.Homestay.PropertyName);
    }

    public async Task<PagedResult<ReviewDto>> ListPublicAsync(int homestayId, PageQuery q, CancellationToken ct = default) =>
        await db.Reviews.AsNoTracking()
            .Where(r => r.HomestayId == homestayId && r.Status == ReviewStatus.Approved && r.Homestay.Status == HomestayStatus.Approved)
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new ReviewDto(r.Id, r.HomestayId, r.Homestay.PropertyName, r.ReviewerName, r.Rating, r.Title, r.Comment, r.Status, r.OwnerResponse, r.CreatedAt))
            .ToPagedAsync(q, ct);

    public async Task<PagedResult<ReviewDto>> ListForModerationAsync(ReviewQuery q, CancellationToken ct = default)
    {
        var query = db.Reviews.AsNoTracking();
        if (!currentUser.HasPermission(Permissions.ModerateReviews))
        {
            var uid = currentUser.UserId;
            query = query.Where(r => r.Homestay.OwnerUserId == uid);
        }
        if (q.HomestayId.HasValue) query = query.Where(r => r.HomestayId == q.HomestayId);
        if (q.Status.HasValue) query = query.Where(r => r.Status == q.Status);
        if (!string.IsNullOrWhiteSpace(q.Search)) query = query.Where(r => r.ReviewerName.Contains(q.Search) || (r.Comment != null && r.Comment.Contains(q.Search)));
        return await query.OrderByDescending(r => r.CreatedAt)
            .Select(r => new ReviewDto(r.Id, r.HomestayId, r.Homestay.PropertyName, r.ReviewerName, r.Rating, r.Title, r.Comment, r.Status, r.OwnerResponse, r.CreatedAt))
            .ToPagedAsync(q, ct);
    }

    public async Task ModerateAsync(int id, ReviewStatus status, CancellationToken ct = default)
    {
        var r = await db.Reviews.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Review", id);
        var previousStatus = r.Status;
        r.Status = status;
        r.ModeratedBy = currentUser.UserId;
        r.ModeratedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await RecalculateRatingAsync(r.HomestayId, ct);
        logger.LogInformation("Review {ReviewId} moderated {PreviousStatus} -> {Status} by user {UserId}", id, previousStatus, status, currentUser.UserId);
    }

    public async Task RespondAsync(int id, string response, CancellationToken ct = default)
    {
        var r = await db.Reviews.Include(x => x.Homestay).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Review", id);
        var isOwner = currentUser.UserId != null && r.Homestay.OwnerUserId == currentUser.UserId;
        if (!isOwner && !currentUser.HasPermission(Permissions.ModerateReviews))
        {
            logger.LogWarning("User {UserId} tried to respond to review {ReviewId} without permission", currentUser.UserId, id);
            throw new ForbiddenException("Only the homestay owner can respond to this review.");
        }
        r.OwnerResponse = response.Trim();
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Review {ReviewId} answered by user {UserId}", id, currentUser.UserId);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var r = await db.Reviews.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Review", id);
        db.Reviews.Remove(r);
        await db.SaveChangesAsync(ct);
        await RecalculateRatingAsync(r.HomestayId, ct);
        logger.LogInformation("Review {ReviewId} deleted by user {UserId}", id, currentUser.UserId);
    }

    private async Task RecalculateRatingAsync(int homestayId, CancellationToken ct)
    {
        var stats = await db.Reviews.Where(r => r.HomestayId == homestayId && r.Status == ReviewStatus.Approved)
            .GroupBy(_ => 1).Select(g => new { Avg = g.Average(r => (decimal)r.Rating), Count = g.Count() })
            .FirstOrDefaultAsync(ct);
        var avg = Math.Round(stats?.Avg ?? 0m, 2);
        var count = stats?.Count ?? 0;
        await db.Homestays.IgnoreQueryFilters().Where(h => h.Id == homestayId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(h => h.AverageRating, avg)
                .SetProperty(h => h.ReviewCount, count), ct);
        logger.LogDebug("Rating recalculated for homestay {HomestayId}: {Average} from {Count} review(s)", homestayId, avg, count);
    }

    private static ReviewDto ToDto(Review r, string? homestayName) =>
        new(r.Id, r.HomestayId, homestayName, r.ReviewerName, r.Rating, r.Title, r.Comment, r.Status, r.OwnerResponse, r.CreatedAt);
}