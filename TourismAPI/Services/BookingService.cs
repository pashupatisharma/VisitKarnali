using System.Data;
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

public interface IBookingService
{
    Task<BookingCreatedResponse> CreateAsync(CreateBookingRequest req, CancellationToken ct = default);
    Task<BookingDto> GetAsync(int id, CancellationToken ct = default);
    Task<BookingDto> LookupAsync(string bookingNumber, string accessCode, CancellationToken ct = default);
    Task<PagedResult<BookingDto>> ListAsync(BookingQuery q, CancellationToken ct = default);
    Task<PagedResult<BookingDto>> ListMineAsync(BookingQuery q, CancellationToken ct = default);
    Task<BookingDto> RespondAsync(int id, BookingDecisionRequest req, CancellationToken ct = default);
    Task<BookingDto> CancelAsync(string idOrNumber, CancelBookingRequest req, CancellationToken ct = default);
    Task<BookingDto> CheckInAsync(int id, CancellationToken ct = default);
    Task<BookingDto> CompleteAsync(int id, CancellationToken ct = default);
    Task<BookingDto> UpdatePaymentAsync(int id, PaymentUpdateRequest req, CancellationToken ct = default);
}

/// <summary>Booking Module (Module 3) – Homestay Booking Workflow steps e–h.</summary>
public class BookingService(
    TourismDbContext db,
    IUnitOfWork uow,
    ICurrentUser currentUser,
    INotificationService notifications,
    IEmailQueue email,
    IConfiguration config,
    ILogger<BookingService> logger) : IBookingService
{
    private int MaxNights => config.GetValue("Booking:MaxNights", 30);
    private int MaxAdvanceDays => config.GetValue("Booking:MaxAdvanceDays", 365);

    public async Task<BookingCreatedResponse> CreateAsync(CreateBookingRequest req, CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var errors = new Dictionary<string, string[]>();
        if (req.CheckIn < today) errors[nameof(req.CheckIn)] = ["Check-in date cannot be in the past."];
        if (req.CheckOut <= req.CheckIn) errors[nameof(req.CheckOut)] = ["Check-out must be after check-in."];
        else if (req.CheckOut.DayNumber - req.CheckIn.DayNumber > MaxNights) errors[nameof(req.CheckOut)] = [$"A booking may not exceed {MaxNights} nights."];
        if (req.CheckIn.DayNumber - today.DayNumber > MaxAdvanceDays) errors[nameof(req.CheckIn)] = [$"Bookings can be made at most {MaxAdvanceDays} days in advance."];
        if (errors.Count > 0) throw new ValidationException(errors);

        var room = await db.Rooms.Include(r => r.Homestay).FirstOrDefaultAsync(r => r.Id == req.RoomId, ct)
                   ?? throw new NotFoundException("Room", req.RoomId);
        if (room.Homestay.Status != HomestayStatus.Approved || room.Homestay.IsDeleted)
        {
            logger.LogInformation("Booking rejected: homestay {HomestayId} is not accepting bookings (room {RoomId})", room.HomestayId, room.Id);
            throw new AppException("This homestay is not currently accepting bookings.");
        }
        if (room.Status != RoomStatus.Available)
        {
            logger.LogInformation("Booking rejected: room {RoomId} is not available", room.Id);
            throw new AppException("This room is not available for booking.");
        }
        if (req.NumberOfGuests > room.Capacity)
            throw new ValidationException(nameof(req.NumberOfGuests), $"This room accommodates at most {room.Capacity} guest(s).");
        if (await HasConflictAsync(room.Id, req.CheckIn, req.CheckOut, null, ct))
        {
            logger.LogInformation("Booking rejected: room {RoomId} already booked for {CheckIn} to {CheckOut}", room.Id, req.CheckIn, req.CheckOut);
            throw new ConflictException("The room is already booked for some of the selected dates.");
        }

        // Prevent request flooding of a single room from the same contact
        var duplicate = await db.Bookings.AnyAsync(b => b.RoomId == room.Id && b.Contact == req.Contact.Trim() &&
            b.BookingStatus == BookingStatus.Pending && b.CheckIn == req.CheckIn && b.CheckOut == req.CheckOut, ct);
        if (duplicate)
        {
            logger.LogWarning("Duplicate pending booking request blocked for room {RoomId} from {Ip}", room.Id, currentUser.IpAddress);
            throw new ConflictException("You already have a pending request for this room and these dates.");
        }

        var nights = req.CheckOut.DayNumber - req.CheckIn.DayNumber;
        var booking = new Booking
        {
            BookingNumber = Codes.WithDate("BK"),
            AccessCode = Codes.Random(10),
            HomestayId = room.HomestayId,
            RoomId = room.Id,
            TouristUserId = currentUser.IsAuthenticated ? currentUser.UserId : null,
            GuestName = req.GuestName.Trim(),
            Contact = req.Contact.Trim(),
            Email = req.Email?.Trim().ToLowerInvariant(),
            Nationality = req.Nationality?.Trim(),
            NumberOfGuests = req.NumberOfGuests,
            CheckIn = req.CheckIn,
            CheckOut = req.CheckOut,
            Nights = nights,
            PricePerNight = room.Price,
            TotalAmount = room.Price * nights,
            SpecialRequest = req.SpecialRequest
        };
        db.Bookings.Add(booking);

        // Notify homestay owner
        if (room.Homestay.OwnerUserId is int ownerId)
        {
            notifications.Notify(
                ownerId,
                "New booking request",
                $"{booking.GuestName} requested {room.RoomName} from {booking.CheckIn:yyyy-MM-dd} to {booking.CheckOut:yyyy-MM-dd}.",
                NotificationType.Booking,
                "/owner/bookings");
        }

        // Notify SuperAdmin and users with ManageBookings permission
        await notifications.NotifyPermissionHoldersAsync(
            Permissions.ManageBookings,
            "New booking request",
            $"{booking.GuestName} requested {room.RoomName} at {room.Homestay.PropertyName}.",
            NotificationType.Booking,
            "/admin/bookings",
            ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation(
            "Booking {BookingNumber} (id {BookingId}) created for room {RoomId} at homestay {HomestayId}, {CheckIn} to {CheckOut}, {Nights} night(s), total {TotalAmount}",
            booking.BookingNumber, booking.Id, room.Id, room.HomestayId, booking.CheckIn, booking.CheckOut, nights, booking.TotalAmount);

        email.Enqueue(booking.Email, $"Booking request {booking.BookingNumber} received", EmailTemplates.BookingReceived(booking, room.Homestay.PropertyName));
        email.Enqueue(room.Homestay.Email, $"New booking request {booking.BookingNumber}", EmailTemplates.NewBookingForOwner(booking, room.Homestay.PropertyName));

        return new BookingCreatedResponse(await ProjectAsync(b => b.Id == booking.Id, ct), booking.AccessCode);
    }

    public async Task<BookingDto> GetAsync(int id, CancellationToken ct = default)
    {
        var b = await db.Bookings.AsNoTracking().Include(x => x.Homestay).FirstOrDefaultAsync(x => x.Id == id, ct)
                ?? throw new NotFoundException("Booking", id);
        EnsureCanView(b);
        return await ProjectAsync(x => x.Id == id, ct);
    }

    public async Task<BookingDto> LookupAsync(string bookingNumber, string accessCode, CancellationToken ct = default)
    {
        var b = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(x => x.BookingNumber == bookingNumber, ct);
        if (b == null || !CryptoEquals(b.AccessCode, accessCode))
        {
            // Never log the access code itself – only the booking number and caller IP
            logger.LogWarning("Booking lookup failed for {BookingNumber} from {Ip}", bookingNumber, currentUser.IpAddress);
            throw new NotFoundException("Booking", bookingNumber);
        }
        return await ProjectAsync(x => x.Id == b.Id, ct);
    }

    public async Task<PagedResult<BookingDto>> ListAsync(BookingQuery q, CancellationToken ct = default)
    {
        var query = db.Bookings.AsNoTracking();
        if (!currentUser.HasPermission(Permissions.ManageBookings))
        {
            // Homestay owners see bookings of their own properties only
            var uid = currentUser.UserId;
            query = query.Where(b => b.Homestay.OwnerUserId == uid);
        }
        return await FilterAndPageAsync(query, q, ct);
    }

    public Task<PagedResult<BookingDto>> ListMineAsync(BookingQuery q, CancellationToken ct = default)
    {
        var uid = currentUser.UserId ?? throw new AppException("Not authenticated.", 401);
        return FilterAndPageAsync(db.Bookings.AsNoTracking().Where(b => b.TouristUserId == uid), q, ct);
    }

    /// <summary>Owner reviews the request: accept / reject / suggest alternative (step f) → confirmation (step g).</summary>
    public async Task<BookingDto> RespondAsync(int id, BookingDecisionRequest req, CancellationToken ct = default)
    {
        await using var tx = await uow.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var b = await LoadForManagementAsync(id, ct);
        if (b.BookingStatus != BookingStatus.Pending)
            throw new AppException($"Only pending bookings can be accepted or rejected (current status: {b.BookingStatus}).");

        var autoRejected = new List<Booking>();
        if (req.Accept)
        {
            if (b.CheckIn < DateOnly.FromDateTime(DateTime.UtcNow))
                throw new AppException("The check-in date has already passed.");
            if (await HasConflictAsync(b.RoomId, b.CheckIn, b.CheckOut, b.Id, ct))
            {
                logger.LogWarning("Booking {BookingNumber} could not be confirmed: room {RoomId} already confirmed for overlapping dates", b.BookingNumber, b.RoomId);
                throw new ConflictException("The room has already been confirmed for overlapping dates.");
            }
            b.BookingStatus = BookingStatus.Confirmed;

            // Dates are now locked: decline other pending requests that overlap
            autoRejected = await db.Bookings.Include(x => x.Homestay)
                .Where(x => x.Id != b.Id && x.RoomId == b.RoomId && x.BookingStatus == BookingStatus.Pending &&
                            x.CheckIn < b.CheckOut && x.CheckOut > b.CheckIn)
                .ToListAsync(ct);
            foreach (var other in autoRejected)
            {
                other.BookingStatus = BookingStatus.Rejected;
                other.OwnerRemarks = "The room is no longer available for the requested dates.";
                other.RespondedAt = DateTime.UtcNow;
            }
        }
        else
        {
            b.BookingStatus = BookingStatus.Rejected;
        }
        b.OwnerRemarks = req.Remarks;
        b.AlternativeSuggestion = req.AlternativeSuggestion;
        b.RespondedAt = DateTime.UtcNow;
        // Notify tourists about booking decisions
        foreach (var x in autoRejected.Prepend(b))
        {
            NotifyGuest(x);

            // Notify SuperAdmin and users with ManageBookings permission
            await notifications.NotifyPermissionHoldersAsync(
                Permissions.ManageBookings,
                $"Booking {x.BookingStatus}",
                $"Booking {x.BookingNumber} at {x.Homestay.PropertyName} has been {x.BookingStatus}.",
                NotificationType.Booking,
                "/admin/bookings",
                ct);
        }

        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Booking {BookingNumber} {Decision} by user {UserId}; {AutoRejectedCount} overlapping request(s) auto-rejected",
            b.BookingNumber, b.BookingStatus, currentUser.UserId, autoRejected.Count);

        foreach (var x in autoRejected.Prepend(b))
            email.Enqueue(x.Email, $"Booking {x.BookingNumber} {x.BookingStatus}", EmailTemplates.BookingStatusChanged(x, x.Homestay.PropertyName));
        if (req.Accept)
            email.Enqueue(b.Homestay.Email, $"Booking {b.BookingNumber} confirmed", EmailTemplates.BookingStatusChanged(b, b.Homestay.PropertyName));
        return await ProjectAsync(x => x.Id == id, ct);
    }

    public async Task<BookingDto> CancelAsync(string idOrNumber, CancelBookingRequest req, CancellationToken ct = default)
    {
        var b = int.TryParse(idOrNumber, out var id)
            ? await db.Bookings.Include(x => x.Homestay).FirstOrDefaultAsync(x => x.Id == id, ct)
            : await db.Bookings.Include(x => x.Homestay).FirstOrDefaultAsync(x => x.BookingNumber == idOrNumber, ct);
        if (b == null) throw new NotFoundException("Booking", idOrNumber);

        var isGuest = (b.TouristUserId != null && b.TouristUserId == currentUser.UserId) ||
                      (!string.IsNullOrEmpty(req.AccessCode) && CryptoEquals(b.AccessCode, req.AccessCode));
        var isManager = IsOwner(b) || currentUser.HasPermission(Permissions.ManageBookings);
        if (!isGuest && !isManager)
        {
            logger.LogWarning("Unauthorized cancel attempt on booking {BookingNumber} from {Ip} (user {UserId})",
                b.BookingNumber, currentUser.IpAddress, currentUser.UserId);
            throw new NotFoundException("Booking", idOrNumber);
        }

        if (b.BookingStatus is not (BookingStatus.Pending or BookingStatus.Confirmed))
            throw new AppException($"A booking with status '{b.BookingStatus}' cannot be cancelled.");
        if (isGuest && !isManager && b.CheckIn <= DateOnly.FromDateTime(DateTime.UtcNow))
            throw new AppException("Bookings can only be cancelled before the check-in date. Please contact the homestay.");
        if (isManager && !isGuest && string.IsNullOrWhiteSpace(req.Reason))
            throw new ValidationException(nameof(req.Reason), "A reason is required when the owner or staff cancels a booking.");

        b.BookingStatus = BookingStatus.Cancelled;
        b.CancelledAt = DateTime.UtcNow;
        b.CancellationReason = req.Reason;

        if (isGuest && b.Homestay.OwnerUserId is int ownerId)
        {
            notifications.Notify(
                ownerId,
                "Booking cancelled",
                $"{b.GuestName} cancelled booking {b.BookingNumber}.",
                NotificationType.Booking,
                "/owner/bookings");
        }
        else
        {
            NotifyGuest(b);
        }

        // Notify SuperAdmin and users with ManageBookings permission
        await notifications.NotifyPermissionHoldersAsync(
            Permissions.ManageBookings,
            "Booking cancelled",
            $"Booking {b.BookingNumber} at {b.Homestay.PropertyName} was cancelled.",
            NotificationType.Booking,
            "/admin/bookings",
            ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Booking {BookingNumber} cancelled by {CancelledBy} (user {UserId})",
            b.BookingNumber, isGuest ? "guest" : "owner/staff", currentUser.UserId);

        email.Enqueue(b.Email, $"Booking {b.BookingNumber} cancelled", EmailTemplates.BookingStatusChanged(b, b.Homestay.PropertyName));
        if (isGuest) email.Enqueue(b.Homestay.Email, $"Booking {b.BookingNumber} cancelled", EmailTemplates.BookingStatusChanged(b, b.Homestay.PropertyName));
        return await ProjectAsync(x => x.Id == b.Id, ct);
    }

    /// <summary>Owner verifies the guest at arrival (step h).</summary>
    public async Task<BookingDto> CheckInAsync(int id, CancellationToken ct = default)
    {
        var b = await LoadForManagementAsync(id, ct);
        if (b.BookingStatus != BookingStatus.Confirmed)
            throw new AppException("Only confirmed bookings can be checked in.");
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (today < b.CheckIn.AddDays(-1) || today >= b.CheckOut)
            throw new AppException($"Check-in is only possible from {b.CheckIn:yyyy-MM-dd} until the day before check-out.");
        b.BookingStatus = BookingStatus.CheckedIn;
        b.CheckedInAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Booking {BookingNumber} checked in by user {UserId}", b.BookingNumber, currentUser.UserId);
        return await ProjectAsync(x => x.Id == id, ct);
    }

    /// <summary>Check-out – the stay is complete and the guest may now leave a review (step i).</summary>
    public async Task<BookingDto> CompleteAsync(int id, CancellationToken ct = default)
    {
        var b = await LoadForManagementAsync(id, ct);
        if (b.BookingStatus != BookingStatus.CheckedIn)
            throw new AppException("Only checked-in bookings can be completed.");
        b.BookingStatus = BookingStatus.Completed;
        b.CompletedAt = DateTime.UtcNow;
        if (b.TouristUserId is int touristId)
            notifications.Notify(touristId, "How was your stay?", $"Please rate your stay at {b.Homestay.PropertyName}.", NotificationType.Review, $"/bookings/{b.BookingNumber}/review");
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Booking {BookingNumber} completed by user {UserId}", b.BookingNumber, currentUser.UserId);
        email.Enqueue(b.Email, "Thank you for staying with us – leave a review",
            EmailTemplates.Wrap("Thank you!", $"<p>Dear {System.Net.WebUtility.HtmlEncode(b.GuestName)},</p><p>We hope you enjoyed your stay at {System.Net.WebUtility.HtmlEncode(b.Homestay.PropertyName)}. Please share your experience by rating your stay using booking number <b>{b.BookingNumber}</b>.</p>"));
        return await ProjectAsync(x => x.Id == id, ct);
    }

    /// <summary>Records payment (cash today; eSewa/Khalti/ConnectIPS integration ready – Chapter 12).</summary>
    public async Task<BookingDto> UpdatePaymentAsync(int id, PaymentUpdateRequest req, CancellationToken ct = default)
    {
        var b = await LoadForManagementAsync(id, ct);
        var previousStatus = b.PaymentStatus;
        b.PaymentStatus = req.PaymentStatus;
        b.PaymentMethod = req.PaymentMethod;
        b.PaymentReference = req.PaymentReference;
        await db.SaveChangesAsync(ct);
        // PaymentReference is intentionally not logged
        logger.LogInformation("Payment updated for booking {BookingNumber}: {PreviousStatus} -> {PaymentStatus} via {PaymentMethod} by user {UserId}",
            b.BookingNumber, previousStatus, b.PaymentStatus, b.PaymentMethod, currentUser.UserId);
        return await ProjectAsync(x => x.Id == id, ct);
    }

    // ------------------------------------------------------------------

    public static Task<bool> HasConflictAsync(TourismDbContext db, int roomId, DateOnly checkIn, DateOnly checkOut, int? excludeId, CancellationToken ct) =>
        db.Bookings.AnyAsync(b => b.RoomId == roomId && b.Id != (excludeId ?? 0) &&
                                  HomestayService.BlockingStatuses.Contains(b.BookingStatus) &&
                                  b.CheckIn < checkOut && b.CheckOut > checkIn, ct);

    private Task<bool> HasConflictAsync(int roomId, DateOnly checkIn, DateOnly checkOut, int? excludeId, CancellationToken ct) =>
        HasConflictAsync(db, roomId, checkIn, checkOut, excludeId, ct);

    private async Task<Booking> LoadForManagementAsync(int id, CancellationToken ct)
    {
        var b = await db.Bookings.Include(x => x.Homestay).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Booking", id);
        if (!IsOwner(b) && !currentUser.HasPermission(Permissions.ManageBookings))
        {
            logger.LogWarning("User {UserId} tried to manage booking {BookingId} without permission", currentUser.UserId, id);
            throw new ForbiddenException("Only the homestay owner or authorised staff can manage this booking.");
        }
        return b;
    }

    private bool IsOwner(Booking b) => currentUser.UserId != null && b.Homestay.OwnerUserId == currentUser.UserId;

    private void EnsureCanView(Booking b)
    {
        if (b.TouristUserId != null && b.TouristUserId == currentUser.UserId) return;
        if (IsOwner(b) || currentUser.HasPermission(Permissions.ManageBookings)) return;
        logger.LogWarning("User {UserId} tried to view booking {BookingId} without permission", currentUser.UserId, b.Id);
        throw new NotFoundException("Booking", b.Id);
    }
    private void NotifyGuest(Booking b)
    {
        if (b.TouristUserId is int touristId)
        {
            notifications.Notify(
                touristId,
                $"Booking {b.BookingStatus}",
                $"Your booking {b.BookingNumber} is now {b.BookingStatus}.",
                NotificationType.Booking,
                "/booking-status");
        }
    }

    private static bool CryptoEquals(string a, string b) =>
        System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
            System.Text.Encoding.UTF8.GetBytes(a), System.Text.Encoding.UTF8.GetBytes(b.Trim().ToUpperInvariant()));

    private async Task<PagedResult<BookingDto>> FilterAndPageAsync(IQueryable<Booking> query, BookingQuery q, CancellationToken ct)
    {
        if (q.HomestayId.HasValue) query = query.Where(b => b.HomestayId == q.HomestayId);
        if (q.Status.HasValue) query = query.Where(b => b.BookingStatus == q.Status);
        if (q.PaymentStatus.HasValue) query = query.Where(b => b.PaymentStatus == q.PaymentStatus);
        if (q.From.HasValue) query = query.Where(b => b.CheckOut > q.From);
        if (q.To.HasValue) query = query.Where(b => b.CheckIn <= q.To);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = q.Search.Trim();
            query = query.Where(b => b.BookingNumber.Contains(s) || b.GuestName.Contains(s) || b.Contact.Contains(s) || (b.Email != null && b.Email.Contains(s)));
        }
        return await query.OrderByDescending(b => b.CreatedAt).Select(Projection).ToPagedAsync(q, ct);
    }

    private async Task<BookingDto> ProjectAsync(Expression<Func<Booking, bool>> predicate, CancellationToken ct) =>
        await db.Bookings.AsNoTracking().Where(predicate).Select(Projection).FirstAsync(ct);

    private static readonly Expression<Func<Booking, BookingDto>> Projection = b => new BookingDto(
        b.Id, b.BookingNumber, b.HomestayId, b.Homestay.PropertyName, b.Homestay.ContactNo, b.RoomId, b.Room.RoomName, b.Room.RoomType,
        b.TouristUserId, b.GuestName, b.Contact, b.Email, b.Nationality, b.NumberOfGuests,
        b.CheckIn, b.CheckOut, b.Nights, b.PricePerNight, b.TotalAmount, b.SpecialRequest,
        b.BookingStatus, b.PaymentStatus, b.PaymentMethod, b.PaymentReference,
        b.OwnerRemarks, b.AlternativeSuggestion, b.RespondedAt, b.CheckedInAt, b.CompletedAt,
        b.CancelledAt, b.CancellationReason,
        b.BookingStatus == BookingStatus.Completed,
        b.CreatedAt);
}