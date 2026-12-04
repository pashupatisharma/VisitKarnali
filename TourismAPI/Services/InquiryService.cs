using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IInquiryService
{
    Task<int> SubmitAsync(InquiryRequest req, CancellationToken ct = default);
    Task<PagedResult<InquiryDto>> ListAsync(InquiryQuery q, CancellationToken ct = default);
    Task<InquiryDto> GetAsync(int id, CancellationToken ct = default);
    Task<InquiryDto> ReplyAsync(int id, InquiryReplyRequest req, CancellationToken ct = default);
    Task CloseAsync(int id, CancellationToken ct = default);
}

/// <summary>Inquiry Management (Module 4): tourist inquiry → reply system → e-mail notification.</summary>
public class InquiryService(
    TourismDbContext db,
    ICurrentUser currentUser,
    INotificationService notifications,
    IEmailQueue email,
    ILogger<InquiryService> logger) : IInquiryService
{
    public async Task<int> SubmitAsync(InquiryRequest r, CancellationToken ct = default)
    {
        Homestay? homestay = null;
        if (r.HomestayId is int hid)
            homestay = await db.Homestays.FirstOrDefaultAsync(h => h.Id == hid && h.Status == HomestayStatus.Approved, ct)
                       ?? throw new ValidationException(nameof(r.HomestayId), "Homestay not found.");
        if (r.DestinationId is int did && !await db.Destinations.AnyAsync(d => d.Id == did, ct))
            throw new ValidationException(nameof(r.DestinationId), "Destination not found.");

        var inquiry = new Inquiry
        {
            Name = r.Name.Trim(),
            Email = r.Email.Trim().ToLowerInvariant(),
            Phone = r.Phone?.Trim(),
            Country = r.Country,
            Subject = r.Subject.Trim(),
            Message = r.Message.Trim(),
            HomestayId = r.HomestayId,
            DestinationId = r.DestinationId,
            PackageId = r.PackageId
        };
        db.Inquiries.Add(inquiry);

        if (homestay?.OwnerUserId is int ownerId)
            notifications.Notify(ownerId, "New inquiry", $"{inquiry.Name}: {inquiry.Subject}", NotificationType.Inquiry, "/owner/inquiries");
        await notifications.NotifyPermissionHoldersAsync(Permissions.ManageInquiries, "New tourist inquiry",
            $"{inquiry.Name}: {inquiry.Subject}", NotificationType.Inquiry, "/admin/inquiries", ct);
        await db.SaveChangesAsync(ct);
        // Name, email and message are personal data and are intentionally not logged
        logger.LogInformation("Inquiry {InquiryId} submitted (homestay {HomestayId}, destination {DestinationId}) from {Ip}",
            inquiry.Id, r.HomestayId, r.DestinationId, currentUser.IpAddress);

        email.Enqueue(inquiry.Email, "We received your inquiry",
            EmailTemplates.Wrap("Thank you for contacting us", $"<p>Dear {System.Net.WebUtility.HtmlEncode(inquiry.Name)},</p><p>We have received your inquiry “{System.Net.WebUtility.HtmlEncode(inquiry.Subject)}” and will respond shortly.</p>"));
        return inquiry.Id;
    }

    public async Task<PagedResult<InquiryDto>> ListAsync(InquiryQuery q, CancellationToken ct = default)
    {
        var query = Scope(db.Inquiries.AsNoTracking());
        if (q.Status.HasValue) query = query.Where(i => i.Status == q.Status);
        if (q.HomestayId.HasValue) query = query.Where(i => i.HomestayId == q.HomestayId);
        if (q.From.HasValue) query = query.Where(i => i.CreatedAt >= q.From);
        if (q.To.HasValue) query = query.Where(i => i.CreatedAt < q.To.Value.AddDays(1));
        if (!string.IsNullOrWhiteSpace(q.Search))
            query = query.Where(i => i.Name.Contains(q.Search) || i.Email.Contains(q.Search) || i.Subject.Contains(q.Search));
        return await query.OrderByDescending(i => i.CreatedAt).Select(Projection).ToPagedAsync(q, ct);
    }

    public async Task<InquiryDto> GetAsync(int id, CancellationToken ct = default) =>
        await Scope(db.Inquiries.AsNoTracking()).Where(i => i.Id == id).Select(Projection).FirstOrDefaultAsync(ct)
        ?? throw new NotFoundException("Inquiry", id);

    public async Task<InquiryDto> ReplyAsync(int id, InquiryReplyRequest r, CancellationToken ct = default)
    {
        var i = await Scope(db.Inquiries).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (i == null)
        {
            // Either it doesn't exist or the caller isn't allowed to see it – the response is the same 404
            logger.LogWarning("Reply to inquiry {InquiryId} failed: not found or not accessible to user {UserId}", id, currentUser.UserId);
            throw new NotFoundException("Inquiry", id);
        }
        i.Reply = r.Reply.Trim();
        i.RepliedBy = currentUser.UserId;
        i.RepliedAt = DateTime.UtcNow;
        i.Status = r.CloseAfterReply ? InquiryStatus.Closed : InquiryStatus.Replied;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Inquiry {InquiryId} replied to by user {UserId}; status {Status}", i.Id, currentUser.UserId, i.Status);
        email.Enqueue(i.Email, $"Re: {i.Subject}", EmailTemplates.InquiryReply(i));
        return await GetAsync(id, ct);
    }

    public async Task CloseAsync(int id, CancellationToken ct = default)
    {
        var i = await Scope(db.Inquiries).FirstOrDefaultAsync(x => x.Id == id, ct);
        if (i == null)
        {
            logger.LogWarning("Close of inquiry {InquiryId} failed: not found or not accessible to user {UserId}", id, currentUser.UserId);
            throw new NotFoundException("Inquiry", id);
        }
        i.Status = InquiryStatus.Closed;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Inquiry {InquiryId} closed by user {UserId}", i.Id, currentUser.UserId);
    }

    /// <summary>Staff see all inquiries; homestay owners only those about their homestays.</summary>
    private IQueryable<Inquiry> Scope(IQueryable<Inquiry> q)
    {
        if (currentUser.HasPermission(Permissions.ManageInquiries)) return q;
        var uid = currentUser.UserId;
        return q.Where(i => i.Homestay != null && i.Homestay.OwnerUserId == uid);
    }

    private static readonly System.Linq.Expressions.Expression<Func<Inquiry, InquiryDto>> Projection = i => new InquiryDto(
        i.Id, i.Name, i.Email, i.Phone, i.Country, i.Subject, i.Message,
        i.HomestayId, i.Homestay != null ? i.Homestay.PropertyName : null,
        i.DestinationId, i.Destination != null ? i.Destination.NameEnglish : null, i.PackageId,
        i.Status, i.Reply, i.RepliedAt, i.CreatedAt);
}