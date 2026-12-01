using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>Homestay portal &amp; Homestay Registration (Module 2).</summary>
[Route("api/homestay")]
public class HomestayController(IHomestayService homestays, IReviewService reviews, IReportService reports) : ApiControllerBase
{
    // ===================== Public =====================

    /// <summary>Approved homestays. Filters: location, ward, price range, minimum rating, facilities, guests, check-in/out availability.</summary>
    [HttpGet("list")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<HomestayListItem>>> List([FromQuery] HomestayQuery q, CancellationToken ct) =>
        Ok(await homestays.ListAsync(q, publicOnly: true, ct));

    /// <summary>Homestay detail page by id or slug.</summary>
    [HttpGet("{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<HomestayDetail>> Get(string idOrSlug, CancellationToken ct)
    {
        var detail = await homestays.GetAsync(idOrSlug, publicView: true, ct);
        if (detail.Status == HomestayStatus.Approved)
            await reports.TrackVisitAsync(new TrackVisitRequest($"/homestays/{detail.Slug}", "homestay", detail.Id, Request.Headers["X-Visitor-Id"].FirstOrDefault(), null), ct);
        return Ok(detail);
    }

    [HttpGet("{id:int}/rooms")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<RoomDto>>> Rooms(int id, CancellationToken ct) => Ok(await homestays.GetRoomsAsync(id, publicView: true, ct));

    /// <summary>Availability calendar: booked date ranges per room between from and to (default: next 60 days).</summary>
    [HttpGet("{id:int}/availability")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<RoomAvailability>>> Availability(int id, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct)
    {
        var start = from ?? DateOnly.FromDateTime(DateTime.UtcNow);
        return Ok(await homestays.GetAvailabilityAsync(id, start, to ?? start.AddDays(60), ct));
    }

    [HttpGet("{id:int}/reviews")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<ReviewDto>>> Reviews(int id, [FromQuery] PageQuery q, CancellationToken ct) =>
        Ok(await reviews.ListPublicAsync(id, q, ct));

    [HttpGet("facilities")]
    [AllowAnonymous]
    public IActionResult Facilities() => Ok(new[]
    {
        "WiFi", "Parking", "Hot Water", "Attached Bathroom", "Air Conditioning", "Fan", "Television", "Local Meals",
        "Organic Farm", "Cultural Program", "Guided Tour", "Bicycle Rental", "Laundry", "Garden", "Power Backup", "Drinking Water"
    });

    // ===================== Owner / staff =====================

    /// <summary>Homestays owned by the logged-in Homestay Owner.</summary>
    [HttpGet("mine")]
    [Authorize(Roles = Roles.HomestayOwner)]
    public async Task<ActionResult<PagedResult<HomestayListItem>>> Mine([FromQuery] PageQuery q, CancellationToken ct) => Ok(await homestays.ListMineAsync(q, ct));

    /// <summary>All homestays in any status (verification queue: status=PendingApproval).</summary>
    [HttpGet("manage")]
    [HasPermission(Permissions.ManageHomestays)]
    public async Task<ActionResult<PagedResult<HomestayListItem>>> Manage([FromQuery] HomestayQuery q, CancellationToken ct) =>
        Ok(await homestays.ListAsync(q, publicOnly: false, ct));

    /// <summary>Owner/property registration – the listing starts in PendingApproval.</summary>
    [HttpPost]
    [Authorize, EnableRateLimiting(PublicWritePolicy)]
    public async Task<ActionResult<HomestayDetail>> Register(HomestayRequest req, CancellationToken ct)
    {
        var h = await homestays.CreateAsync(req, ct);
        return CreatedAtAction(nameof(Get), new { idOrSlug = h.Id }, h);
    }

    [HttpPut("{id:int}")]
    [Authorize]
    public async Task<ActionResult<HomestayDetail>> Update(int id, HomestayRequest req, CancellationToken ct) => Ok(await homestays.UpdateAsync(id, req, ct));

    /// <summary>Municipality verification: Approved, Rejected (returned for correction) or Suspended.</summary>
    [HttpPost("{id:int}/decision")]
    [HasPermission(Permissions.ApproveHomestays)]
    public async Task<IActionResult> Decide(int id, HomestayDecisionRequest req, CancellationToken ct)
    {
        await homestays.DecideAsync(id, req, ct);
        return NoContent();
    }

    [HttpDelete("{id:int}")]
    [Authorize]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await homestays.DeleteAsync(id, ct);
        return NoContent();
    }

    [HttpGet("{id:int}/rooms/manage")]
    [Authorize]
    public async Task<ActionResult<IReadOnlyList<RoomDto>>> ManageRooms(int id, CancellationToken ct)
    {
        await homestays.LoadForManagementAsync(id, Permissions.ManageHomestays, ct);
        return Ok(await homestays.GetRoomsAsync(id, publicView: false, ct));
    }

    [HttpPost("{id:int}/rooms")]
    [Authorize]
    public async Task<ActionResult<RoomDto>> AddRoom(int id, RoomRequest req, CancellationToken ct) => Ok(await homestays.SaveRoomAsync(id, null, req, ct));

    [HttpPut("{id:int}/rooms/{roomId:int}")]
    [Authorize]
    public async Task<ActionResult<RoomDto>> UpdateRoom(int id, int roomId, RoomRequest req, CancellationToken ct) => Ok(await homestays.SaveRoomAsync(id, roomId, req, ct));

    [HttpDelete("{id:int}/rooms/{roomId:int}")]
    [Authorize]
    public async Task<IActionResult> DeleteRoom(int id, int roomId, CancellationToken ct)
    {
        await homestays.DeleteRoomAsync(id, roomId, ct);
        return NoContent();
    }
}
