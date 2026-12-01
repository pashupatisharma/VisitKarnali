using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OutputCaching;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>Public Tourism Portal (Module 1) and tourism content management.</summary>
[Route("api/tourism")]
public class TourismController(IDestinationService destinations, ITourismInfoService info, IReportService reports) : ApiControllerBase
{
    // ===================== Public =====================

    /// <summary>Destination search / list (published only). Filter by category, featured, ward; sort by name, popular, newest.</summary>
    [HttpGet("destination")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<DestinationListItem>>> Destinations([FromQuery] DestinationQuery q, CancellationToken ct) =>
        Ok(await destinations.ListAsync(q, publicOnly: true, ct));

    /// <summary>Destination detail by id or slug (includes gallery, nearby attractions/homestays, upcoming events).</summary>
    [HttpGet("detail/{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<DestinationDetail>> Detail(string idOrSlug, CancellationToken ct)
    {
        var detail = await destinations.GetAsync(idOrSlug, publicOnly: true, ct);
        await reports.TrackVisitAsync(new TrackVisitRequest($"/destinations/{detail.Slug}", "destination", detail.Id, Request.Headers["X-Visitor-Id"].FirstOrDefault(), null), ct);
        return Ok(detail);
    }

    [HttpGet("categories")]
    [AllowAnonymous, OutputCache(Duration = 3600)]
    public IActionResult Categories() =>
        Ok(Enum.GetValues<DestinationCategory>().Select(c => new { value = (int)c, name = c.ToString() }));

    [HttpGet("packages")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<PackageDto>>> Packages([FromQuery] PackageQuery q, CancellationToken ct) =>
        Ok(await info.ListPackagesAsync(q, publicOnly: true, ct));

    [HttpGet("packages/{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<PackageDto>> Package(string idOrSlug, CancellationToken ct) => Ok(await info.GetPackageAsync(idOrSlug, publicOnly: true, ct));

    /// <summary>Local cuisine and handicraft promotion. type = Cuisine | Handicraft.</summary>
    [HttpGet("products")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<LocalProductDto>>> Products([FromQuery] LocalProductType? type, CancellationToken ct) =>
        Ok(await info.ListProductsAsync(type, publicOnly: true, ct));

    [HttpGet("cuisine")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<LocalProductDto>>> Cuisine(CancellationToken ct) =>
        Ok(await info.ListProductsAsync(LocalProductType.Cuisine, publicOnly: true, ct));

    [HttpGet("handicrafts")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<LocalProductDto>>> Handicrafts(CancellationToken ct) =>
        Ok(await info.ListProductsAsync(LocalProductType.Handicraft, publicOnly: true, ct));

    [HttpGet("transport")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<TransportDto>>> Transport(CancellationToken ct) => Ok(await info.ListTransportAsync(publicOnly: true, ct));

    [HttpGet("emergency-contacts")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<EmergencyContactDto>>> EmergencyContacts(CancellationToken ct) =>
        Ok(await info.ListEmergencyContactsAsync(publicOnly: true, ct));

    /// <summary>Tourism statistics block for the home page.</summary>
    [HttpGet("stats")]
    [AllowAnonymous, OutputCache(Duration = 300)]
    public async Task<ActionResult<PublicStats>> Stats(CancellationToken ct) => Ok(await reports.GetPublicStatsAsync(ct));

    // ===================== Management: destinations =====================

    /// <summary>All destinations in any status (admin list).</summary>
    [HttpGet("manage/destination")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<PagedResult<DestinationListItem>>> ManageDestinations([FromQuery] DestinationQuery q, CancellationToken ct) =>
        Ok(await destinations.ListAsync(q, publicOnly: false, ct));

    [HttpGet("manage/destination/{id:int}")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<DestinationDetail>> ManageDetail(int id, CancellationToken ct) =>
        Ok(await destinations.GetAsync(id.ToString(), publicOnly: false, ct));

    [HttpPost("destination")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<DestinationDetail>> CreateDestination(DestinationRequest req, CancellationToken ct)
    {
        var d = await destinations.CreateAsync(req, ct);
        return CreatedAtAction(nameof(ManageDetail), new { id = d.Id }, d);
    }

    [HttpPut("destination/{id:int}")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<DestinationDetail>> UpdateDestination(int id, DestinationRequest req, CancellationToken ct) =>
        Ok(await destinations.UpdateAsync(id, req, ct));

    /// <summary>Submit a draft for review.</summary>
    [HttpPost("destination/{id:int}/submit")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<IActionResult> SubmitDestination(int id, CancellationToken ct)
    {
        await destinations.SubmitAsync(id, ct);
        return NoContent();
    }

    /// <summary>Review &amp; approve (publish) or reject content.</summary>
    [HttpPost("destination/{id:int}/review")]
    [HasPermission(Permissions.ApproveContent)]
    public async Task<IActionResult> ReviewDestination(int id, ReviewDecisionRequest req, CancellationToken ct)
    {
        await destinations.ReviewAsync(id, req, ct);
        return NoContent();
    }

    [HttpPost("destination/{id:int}/archive")]
    [HasPermission(Permissions.ApproveContent)]
    public async Task<IActionResult> ArchiveDestination(int id, CancellationToken ct)
    {
        await destinations.ArchiveAsync(id, ct);
        return NoContent();
    }

    [HttpDelete("destination/{id:int}")]
    [HasPermission(Permissions.ApproveContent)]
    public async Task<IActionResult> DeleteDestination(int id, CancellationToken ct)
    {
        await destinations.DeleteAsync(id, ct);
        return NoContent();
    }

    // ===================== Management: packages & info =====================

    [HttpGet("manage/packages")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<PagedResult<PackageDto>>> ManagePackages([FromQuery] PackageQuery q, CancellationToken ct) =>
        Ok(await info.ListPackagesAsync(q, publicOnly: false, ct));

    [HttpPost("packages")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<PackageDto>> CreatePackage(PackageRequest req, CancellationToken ct) => Ok(await info.SavePackageAsync(null, req, ct));

    [HttpPut("packages/{id:int}")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<ActionResult<PackageDto>> UpdatePackage(int id, PackageRequest req, CancellationToken ct) => Ok(await info.SavePackageAsync(id, req, ct));

    [HttpDelete("packages/{id:int}")]
    [HasPermission(Permissions.ManageDestinations)]
    public async Task<IActionResult> DeletePackage(int id, CancellationToken ct)
    {
        await info.DeletePackageAsync(id, ct);
        return NoContent();
    }

    [HttpGet("manage/products")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<IReadOnlyList<LocalProductDto>>> ManageProducts([FromQuery] LocalProductType? type, CancellationToken ct) =>
        Ok(await info.ListProductsAsync(type, publicOnly: false, ct));

    [HttpPost("products")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<LocalProductDto>> CreateProduct(LocalProductRequest req, CancellationToken ct) => Ok(await info.SaveProductAsync(null, req, ct));

    [HttpPut("products/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<LocalProductDto>> UpdateProduct(int id, LocalProductRequest req, CancellationToken ct) => Ok(await info.SaveProductAsync(id, req, ct));

    [HttpDelete("products/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<IActionResult> DeleteProduct(int id, CancellationToken ct)
    {
        await info.DeleteProductAsync(id, ct);
        return NoContent();
    }

    [HttpGet("manage/transport")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<IReadOnlyList<TransportDto>>> ManageTransport(CancellationToken ct) => Ok(await info.ListTransportAsync(publicOnly: false, ct));

    [HttpPost("transport")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<TransportDto>> CreateTransport(TransportRequest req, CancellationToken ct) => Ok(await info.SaveTransportAsync(null, req, ct));

    [HttpPut("transport/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<TransportDto>> UpdateTransport(int id, TransportRequest req, CancellationToken ct) => Ok(await info.SaveTransportAsync(id, req, ct));

    [HttpDelete("transport/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<IActionResult> DeleteTransport(int id, CancellationToken ct)
    {
        await info.DeleteTransportAsync(id, ct);
        return NoContent();
    }

    [HttpGet("manage/emergency-contacts")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<IReadOnlyList<EmergencyContactDto>>> ManageEmergency(CancellationToken ct) =>
        Ok(await info.ListEmergencyContactsAsync(publicOnly: false, ct));

    [HttpPost("emergency-contacts")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<EmergencyContactDto>> CreateEmergency(EmergencyContactRequest req, CancellationToken ct) =>
        Ok(await info.SaveEmergencyContactAsync(null, req, ct));

    [HttpPut("emergency-contacts/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<EmergencyContactDto>> UpdateEmergency(int id, EmergencyContactRequest req, CancellationToken ct) =>
        Ok(await info.SaveEmergencyContactAsync(id, req, ct));

    [HttpDelete("emergency-contacts/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<IActionResult> DeleteEmergency(int id, CancellationToken ct)
    {
        await info.DeleteEmergencyContactAsync(id, ct);
        return NoContent();
    }
}

/// <summary>GIS &amp; Location Services and site-wide search.</summary>
[Route("api")]
[AllowAnonymous]
public class GisController(IGisService gis) : ApiControllerBase
{
    /// <summary>Map markers. types = comma-separated subset of destination,homestay,event.</summary>
    [HttpGet("gis/markers")]
    [OutputCache(Duration = 120, VaryByQueryKeys = ["types"])]
    public async Task<ActionResult<IReadOnlyList<MapMarker>>> Markers([FromQuery] string? types, CancellationToken ct) =>
        Ok(await gis.GetMarkersAsync(types, ct));

    /// <summary>Markers as a GeoJSON FeatureCollection (ready for Leaflet / OpenStreetMap / Google Maps Data layer).</summary>
    [HttpGet("gis/geojson")]
    [OutputCache(Duration = 120, VaryByQueryKeys = ["types"])]
    public async Task<IActionResult> GeoJson([FromQuery] string? types, CancellationToken ct)
    {
        var markers = await gis.GetMarkersAsync(types, ct);
        return Ok(new
        {
            type = "FeatureCollection",
            features = markers.Select(m => new
            {
                type = "Feature",
                geometry = new { type = "Point", coordinates = new[] { m.Longitude, m.Latitude } },
                properties = new { m.Type, m.Id, m.Name, m.NameNepali, m.Slug, m.Category, m.Image, m.Extra }
            })
        });
    }

    [HttpGet("gis/nearby")]
    public async Task<ActionResult<IReadOnlyList<NearbyItem>>> Nearby([FromQuery] NearbyQuery q, CancellationToken ct) => Ok(await gis.GetNearbyAsync(q, ct));

    /// <summary>Global search across destinations, homestays, events, packages and articles.</summary>
    [HttpGet("search")]
    public async Task<ActionResult<IReadOnlyList<SearchResultItem>>> Search([FromQuery] string q, [FromQuery] int limit = 5, CancellationToken ct = default) =>
        Ok(await gis.SearchAsync(q ?? "", limit, ct));
}
