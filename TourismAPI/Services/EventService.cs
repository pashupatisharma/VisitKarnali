using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IEventService
{
    Task<PagedResult<EventListItem>> ListAsync(EventQuery q, bool publicOnly, CancellationToken ct = default);
    Task<IReadOnlyList<EventListItem>> CalendarAsync(int year, int month, CancellationToken ct = default);
    Task<EventDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default);
    Task<EventDetail> SaveAsync(int? id, EventRequest req, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);
    Task RegisterAsync(int eventId, EventRegistrationRequest req, CancellationToken ct = default);
    Task<PagedResult<EventParticipantDto>> ParticipantsAsync(int eventId, PageQuery q, CancellationToken ct = default);

    Task<IReadOnlyList<BannerDto>> ListBannersAsync(bool activeOnly, CancellationToken ct = default);
    Task<BannerDto> SaveBannerAsync(int? id, BannerRequest req, CancellationToken ct = default);
    Task DeleteBannerAsync(int id, CancellationToken ct = default);
}

/// <summary>Event Management (Module 6): events, festivals, promotions, banners.</summary>
public class EventService(
    TourismDbContext db,
    ICurrentUser currentUser,
    IHtmlSanitizerService sanitizer,
    IEmailQueue email,
    ILogger<EventService> logger) : IEventService
{
    public static readonly Expression<Func<Event, EventListItem>> ListProjection = e => new EventListItem(
        e.Id, e.EventName, e.EventNameNepali, e.Slug, e.EventType, e.StartDate, e.EndDate, e.Venue, e.Image, e.IsFeatured, e.Status);

    public async Task<PagedResult<EventListItem>> ListAsync(EventQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = db.Events.AsNoTracking();
        if (publicOnly) query = query.Where(e => e.Status == ContentStatus.Published);
        else if (q.Status.HasValue) query = query.Where(e => e.Status == q.Status);
        if (q.Type.HasValue) query = query.Where(e => e.EventType == q.Type);
        if (q.Featured.HasValue) query = query.Where(e => e.IsFeatured == q.Featured);
        if (q.DestinationId.HasValue) query = query.Where(e => e.DestinationId == q.DestinationId);
        if (q.From.HasValue) query = query.Where(e => (e.EndDate ?? e.StartDate) >= q.From);
        if (q.To.HasValue) query = query.Where(e => e.StartDate <= q.To);
        if (!string.IsNullOrWhiteSpace(q.Search))
            query = query.Where(e => e.EventName.Contains(q.Search) || (e.EventNameNepali != null && e.EventNameNepali.Contains(q.Search)) || (e.Venue != null && e.Venue.Contains(q.Search)));

        var today = DateTime.UtcNow.Date;
        var when = q.When?.ToLowerInvariant() ?? (publicOnly ? "upcoming" : "all");
        query = when switch
        {
            "upcoming" => query.Where(e => (e.EndDate ?? e.StartDate) >= today).OrderBy(e => e.StartDate),
            "past" => query.Where(e => (e.EndDate ?? e.StartDate) < today).OrderByDescending(e => e.StartDate),
            _ => query.OrderByDescending(e => e.StartDate)
        };
        return await query.Select(ListProjection).ToPagedAsync(q, ct);
    }

    /// <summary>Event calendar – all published events overlapping the given month.</summary>
    public async Task<IReadOnlyList<EventListItem>> CalendarAsync(int year, int month, CancellationToken ct = default)
    {
        if (month is < 1 or > 12 || year is < 2000 or > 2200) throw new ValidationException("month", "Invalid year/month.");
        var start = new DateTime(year, month, 1);
        var end = start.AddMonths(1);
        return await db.Events.AsNoTracking()
            .Where(e => e.Status == ContentStatus.Published && e.StartDate < end && (e.EndDate ?? e.StartDate) >= start)
            .OrderBy(e => e.StartDate).Select(ListProjection).ToListAsync(ct);
    }

    public async Task<EventDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default)
    {
        var q = db.Events.AsNoTracking().Include(e => e.Destination);
        var e = int.TryParse(idOrSlug, out var id) ? await q.FirstOrDefaultAsync(x => x.Id == id, ct) : await q.FirstOrDefaultAsync(x => x.Slug == idOrSlug, ct);
        if (e == null || (publicOnly && e.Status != ContentStatus.Published)) throw new NotFoundException("Event", idOrSlug);
        return await ToDetailAsync(e, ct);
    }

    public async Task<EventDetail> SaveAsync(int? id, EventRequest r, CancellationToken ct = default)
    {
        if (r.EndDate.HasValue && r.EndDate < r.StartDate)
            throw new ValidationException(nameof(r.EndDate), "End date must be on or after the start date.");
        if (r.DestinationId is int did && !await db.Destinations.AnyAsync(d => d.Id == did, ct))
            throw new ValidationException(nameof(r.DestinationId), "Destination not found.");

        Event e;
        if (id is int existing)
            e = await db.Events.FirstOrDefaultAsync(x => x.Id == existing, ct) ?? throw new NotFoundException("Event", existing);
        else
        {
            e = new Event { Slug = await Slug.UniqueAsync(r.EventName, s => db.Events.IgnoreQueryFilters().AnyAsync(x => x.Slug == s, ct)) };
            db.Events.Add(e);
        }
        e.EventName = r.EventName.Trim();
        e.EventNameNepali = r.EventNameNepali?.Trim();
        e.EventType = r.EventType;
        e.StartDate = r.StartDate;
        e.EndDate = r.EndDate;
        e.Venue = r.Venue;
        e.DestinationId = r.DestinationId;
        e.Description = sanitizer.Sanitize(r.Description);
        e.DescriptionNepali = sanitizer.Sanitize(r.DescriptionNepali);
        e.Image = r.Image;
        e.Latitude = r.Latitude;
        e.Longitude = r.Longitude;
        e.Organizer = r.Organizer;
        e.ContactInfo = r.ContactInfo;
        e.IsFeatured = r.IsFeatured;
        e.AllowRegistration = r.AllowRegistration;
        e.MaxParticipants = r.MaxParticipants;
        // Publishing requires the content approval permission
        e.Status = r.Status == ContentStatus.Published && !currentUser.HasPermission(Permissions.ApproveContent)
            ? ContentStatus.PendingApproval
            : r.Status;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Event {EventId} {Action} by user {UserId} (status {Status}{Downgraded})",
            e.Id, id is null ? "created" : "updated", currentUser.UserId, e.Status,
            r.Status != e.Status ? $", requested {r.Status} but approval permission is required" : "");
        await db.Entry(e).Reference(x => x.Destination).LoadAsync(ct);
        return await ToDetailAsync(e, ct);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var e = await db.Events.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Event", id);
        db.Events.Remove(e);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Event {EventId} deleted by user {UserId}", id, currentUser.UserId);
    }

    public async Task RegisterAsync(int eventId, EventRegistrationRequest r, CancellationToken ct = default)
    {
        var e = await db.Events.FirstOrDefaultAsync(x => x.Id == eventId && x.Status == ContentStatus.Published, ct)
                ?? throw new NotFoundException("Event", eventId);
        if (!e.AllowRegistration) throw new AppException("Registration is not open for this event.");
        if ((e.EndDate ?? e.StartDate) < DateTime.UtcNow.Date) throw new AppException("This event has already ended.");
        if (e.MaxParticipants is int max)
        {
            var registered = await db.EventParticipants.Where(p => p.EventId == eventId).SumAsync(p => (int?)p.NumberOfPeople, ct) ?? 0;
            if (registered + r.NumberOfPeople > max)
            {
                logger.LogInformation("Registration for event {EventId} rejected: fully booked ({Registered}/{Max})", eventId, registered, max);
                throw new ConflictException("Sorry, the event is fully booked.");
            }
        }
        if (await db.EventParticipants.AnyAsync(p => p.EventId == eventId && p.Phone == r.Phone.Trim(), ct))
        {
            logger.LogInformation("Duplicate registration for event {EventId} blocked from {Ip}", eventId, currentUser.IpAddress);
            throw new ConflictException("This phone number is already registered for the event.");
        }

        db.EventParticipants.Add(new EventParticipant
        {
            EventId = eventId,
            UserId = currentUser.UserId,
            Name = r.Name.Trim(),
            Email = r.Email?.Trim(),
            Phone = r.Phone.Trim(),
            NumberOfPeople = r.NumberOfPeople,
            Country = r.Country
        });
        await db.SaveChangesAsync(ct);
        // Participant name, phone and email are personal data and are intentionally not logged
        logger.LogInformation("Registration received for event {EventId}: {People} person(s)", eventId, r.NumberOfPeople);
        email.Enqueue(r.Email, $"Registration confirmed: {e.EventName}",
            EmailTemplates.Wrap("Event registration", $"<p>Dear {System.Net.WebUtility.HtmlEncode(r.Name)},</p><p>You are registered for <b>{System.Net.WebUtility.HtmlEncode(e.EventName)}</b> on {e.StartDate:yyyy-MM-dd}.</p>"));
    }

    public async Task<PagedResult<EventParticipantDto>> ParticipantsAsync(int eventId, PageQuery q, CancellationToken ct = default) =>
        await db.EventParticipants.AsNoTracking().Where(p => p.EventId == eventId)
            .OrderByDescending(p => p.RegisteredUtc)
            .Select(p => new EventParticipantDto(p.Id, p.Name, p.Email, p.Phone, p.NumberOfPeople, p.Country, p.RegisteredUtc))
            .ToPagedAsync(q, ct);

    // ---------------- Banners ----------------
    public async Task<IReadOnlyList<BannerDto>> ListBannersAsync(bool activeOnly, CancellationToken ct = default)
    {
        var q = db.Banners.AsNoTracking();
        if (activeOnly)
        {
            var now = DateTime.UtcNow;
            q = q.Where(b => b.IsActive && (b.StartDate == null || b.StartDate <= now) && (b.EndDate == null || b.EndDate >= now));
        }
        return await q.OrderBy(b => b.DisplayOrder)
            .Select(b => new BannerDto(b.Id, b.Title, b.TitleNepali, b.Subtitle, b.Image, b.LinkUrl, b.ButtonText, b.DisplayOrder, b.StartDate, b.EndDate, b.IsActive))
            .ToListAsync(ct);
    }

    public async Task<BannerDto> SaveBannerAsync(int? id, BannerRequest r, CancellationToken ct = default)
    {
        Banner b;
        if (id is int existing) b = await db.Banners.FirstOrDefaultAsync(x => x.Id == existing, ct) ?? throw new NotFoundException("Banner", existing);
        else { b = new Banner(); db.Banners.Add(b); }
        b.Title = r.Title.Trim();
        b.TitleNepali = r.TitleNepali;
        b.Subtitle = r.Subtitle;
        b.Image = r.Image;
        b.LinkUrl = r.LinkUrl;
        b.ButtonText = r.ButtonText;
        b.DisplayOrder = r.DisplayOrder;
        b.StartDate = r.StartDate;
        b.EndDate = r.EndDate;
        b.IsActive = r.IsActive;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Banner {BannerId} {Action} by user {UserId} (active: {IsActive})", b.Id, id is null ? "created" : "updated", currentUser.UserId, b.IsActive);
        return new BannerDto(b.Id, b.Title, b.TitleNepali, b.Subtitle, b.Image, b.LinkUrl, b.ButtonText, b.DisplayOrder, b.StartDate, b.EndDate, b.IsActive);
    }

    public async Task DeleteBannerAsync(int id, CancellationToken ct = default)
    {
        var b = await db.Banners.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Banner", id);
        db.Banners.Remove(b);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Banner {BannerId} deleted by user {UserId}", id, currentUser.UserId);
    }

    private async Task<EventDetail> ToDetailAsync(Event e, CancellationToken ct)
    {
        var registered = await db.EventParticipants.Where(p => p.EventId == e.Id).SumAsync(p => (int?)p.NumberOfPeople, ct) ?? 0;
        var gallery = await db.GalleryItems.AsNoTracking().Where(g => g.EventId == e.Id && g.IsPublished)
            .OrderBy(g => g.DisplayOrder).ToListAsync(ct);
        return new EventDetail(e.Id, e.EventName, e.EventNameNepali, e.Slug, e.EventType, e.StartDate, e.EndDate, e.Venue,
            e.DestinationId, e.Destination?.NameEnglish, e.Description, e.DescriptionNepali, e.Image, e.Latitude, e.Longitude,
            e.Organizer, e.ContactInfo, e.IsFeatured, e.AllowRegistration, e.MaxParticipants, registered, e.Status,
            gallery.Select(GalleryService.ToMediaDto).ToList());
    }
}