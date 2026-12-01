using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

public record BookingLookupRequest([Required, MaxLength(32)] string BookingNumber, [Required, MaxLength(64)] string AccessCode);

/// <summary>Booking Module (Module 3).</summary>
[Route("api/booking")]
public class BookingController(IBookingService bookings) : ApiControllerBase
{
    /// <summary>Submit a booking request (guests do not need an account). Returns an access code for later lookup/cancellation.</summary>
    [HttpPost("create")]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<ActionResult<BookingCreatedResponse>> Create(CreateBookingRequest req, CancellationToken ct)
    {
        var result = await bookings.CreateAsync(req, ct);
        return Created($"/api/booking/{result.Booking.Id}", result);
    }

    /// <summary>Booking status for guests: booking number + access code.</summary>
    [HttpPost("lookup")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<ActionResult<BookingDto>> Lookup(BookingLookupRequest req, CancellationToken ct) =>
        Ok(await bookings.LookupAsync(req.BookingNumber.Trim(), req.AccessCode, ct));

    /// <summary>Cancel by id or booking number. Guests supply AccessCode; owners/staff must give a Reason.</summary>
    [HttpPost("{idOrNumber}/cancel")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<ActionResult<BookingDto>> Cancel(string idOrNumber, CancelBookingRequest req, CancellationToken ct) =>
        Ok(await bookings.CancelAsync(idOrNumber, req, ct));

    /// <summary>Booking history of the logged-in tourist.</summary>
    [HttpGet("my")]
    [Authorize]
    public async Task<ActionResult<PagedResult<BookingDto>>> My([FromQuery] BookingQuery q, CancellationToken ct) => Ok(await bookings.ListMineAsync(q, ct));

    /// <summary>Bookings for management: staff see all, homestay owners see their own properties.</summary>
    [HttpGet]
    [Authorize]
    public async Task<ActionResult<PagedResult<BookingDto>>> List([FromQuery] BookingQuery q, CancellationToken ct)
    {
        if (!User.IsInRole(Roles.HomestayOwner) && !User.IsInRole(Roles.SuperAdmin) && !User.HasClaim(AppClaimTypes.Permission, Permissions.ManageBookings))
            return Forbid();
        return Ok(await bookings.ListAsync(q, ct));
    }

    [HttpGet("{id:int}")]
    [Authorize]
    public async Task<ActionResult<BookingDto>> Get(int id, CancellationToken ct) => Ok(await bookings.GetAsync(id, ct));

    /// <summary>Owner accepts or rejects a pending request (optionally suggesting alternatives).</summary>
    [HttpPost("{id:int}/respond")]
    [Authorize]
    public async Task<ActionResult<BookingDto>> Respond(int id, BookingDecisionRequest req, CancellationToken ct) => Ok(await bookings.RespondAsync(id, req, ct));

    [HttpPost("{id:int}/check-in")]
    [Authorize]
    public async Task<ActionResult<BookingDto>> CheckIn(int id, CancellationToken ct) => Ok(await bookings.CheckInAsync(id, ct));

    /// <summary>Check-out: marks the stay as completed and invites the guest to review.</summary>
    [HttpPost("{id:int}/complete")]
    [Authorize]
    public async Task<ActionResult<BookingDto>> Complete(int id, CancellationToken ct) => Ok(await bookings.CompleteAsync(id, ct));

    [HttpPut("{id:int}/payment")]
    [Authorize]
    public async Task<ActionResult<BookingDto>> Payment(int id, PaymentUpdateRequest req, CancellationToken ct) => Ok(await bookings.UpdatePaymentAsync(id, req, ct));
}

/// <summary>Review Management (Module 5).</summary>
[Route("api/reviews")]
public class ReviewsController(IReviewService reviews) : ApiControllerBase
{
    /// <summary>Submit a review for a completed stay (booking number + access code, or as the logged-in guest).</summary>
    [HttpPost]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<ActionResult<ReviewDto>> Create(CreateReviewRequest req, CancellationToken ct) => Ok(await reviews.CreateAsync(req, ct));

    /// <summary>Moderation queue (staff) or reviews of own homestays (owners).</summary>
    [HttpGet("manage")]
    [Authorize]
    public async Task<ActionResult<PagedResult<ReviewDto>>> Manage([FromQuery] ReviewQuery q, CancellationToken ct) => Ok(await reviews.ListForModerationAsync(q, ct));

    [HttpPost("{id:int}/moderate")]
    [HasPermission(Permissions.ModerateReviews)]
    public async Task<IActionResult> Moderate(int id, ModerateReviewRequest req, CancellationToken ct)
    {
        await reviews.ModerateAsync(id, req.Status, ct);
        return NoContent();
    }

    [HttpPost("{id:int}/respond")]
    [Authorize]
    public async Task<IActionResult> Respond(int id, OwnerResponseRequest req, CancellationToken ct)
    {
        await reviews.RespondAsync(id, req.Response, ct);
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    [HasPermission(Permissions.ModerateReviews)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await reviews.DeleteAsync(id, ct);
        return NoContent();
    }
}
