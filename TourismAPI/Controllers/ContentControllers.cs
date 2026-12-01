using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OutputCaching;
using Microsoft.AspNetCore.RateLimiting;
using TourismAPI.Common;
using TourismAPI.Domain;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>Event Management (Module 6): events, festivals, tourism promotions and banners.</summary>
[Route("api/event")]
public class EventController(IEventService events) : ApiControllerBase
{
    /// <summary>Published events. when = upcoming (default) | past | all; type = Event | Festival | Promotion | Exhibition.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<EventListItem>>> List([FromQuery] EventQuery q, CancellationToken ct) => Ok(await events.ListAsync(q, publicOnly: true, ct));

    [HttpGet("festivals")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<EventListItem>>> Festivals([FromQuery] EventQuery q, CancellationToken ct)
    {
        q.Type = EventType.Festival;
        q.When ??= "all";
        return Ok(await events.ListAsync(q, publicOnly: true, ct));
    }

    /// <summary>Event calendar for a month.</summary>
    [HttpGet("calendar")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<EventListItem>>> Calendar([FromQuery] int? year, [FromQuery] int? month, CancellationToken ct) =>
        Ok(await events.CalendarAsync(year ?? DateTime.UtcNow.Year, month ?? DateTime.UtcNow.Month, ct));

    [HttpGet("{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<EventDetail>> Get(string idOrSlug, CancellationToken ct) => Ok(await events.GetAsync(idOrSlug, publicOnly: true, ct));

    [HttpPost("{id:int}/register")]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<IActionResult> Register(int id, EventRegistrationRequest req, CancellationToken ct)
    {
        await events.RegisterAsync(id, req, ct);
        return Accepted(new { message = "Registration successful." });
    }

    // ---------- Management ----------

    [HttpGet("manage")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<PagedResult<EventListItem>>> Manage([FromQuery] EventQuery q, CancellationToken ct) => Ok(await events.ListAsync(q, publicOnly: false, ct));

    [HttpGet("manage/{id:int}")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<EventDetail>> ManageGet(int id, CancellationToken ct) => Ok(await events.GetAsync(id.ToString(), publicOnly: false, ct));

    [HttpPost]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<EventDetail>> Create(EventRequest req, CancellationToken ct) => Ok(await events.SaveAsync(null, req, ct));

    [HttpPut("{id:int}")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<EventDetail>> Update(int id, EventRequest req, CancellationToken ct) => Ok(await events.SaveAsync(id, req, ct));

    [HttpDelete("{id:int}")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await events.DeleteAsync(id, ct);
        return NoContent();
    }

    [HttpGet("{id:int}/participants")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<PagedResult<EventParticipantDto>>> Participants(int id, [FromQuery] PageQuery q, CancellationToken ct) =>
        Ok(await events.ParticipantsAsync(id, q, ct));

    // ---------- Banners ----------

    [HttpGet("/api/banners")]
    [AllowAnonymous, OutputCache(Duration = 60)]
    public async Task<ActionResult<IReadOnlyList<BannerDto>>> Banners(CancellationToken ct) => Ok(await events.ListBannersAsync(activeOnly: true, ct));

    [HttpGet("/api/banners/manage")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<IReadOnlyList<BannerDto>>> ManageBanners(CancellationToken ct) => Ok(await events.ListBannersAsync(activeOnly: false, ct));

    [HttpPost("/api/banners")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<BannerDto>> CreateBanner(BannerRequest req, CancellationToken ct) => Ok(await events.SaveBannerAsync(null, req, ct));

    [HttpPut("/api/banners/{id:int}")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<ActionResult<BannerDto>> UpdateBanner(int id, BannerRequest req, CancellationToken ct) => Ok(await events.SaveBannerAsync(id, req, ct));

    [HttpDelete("/api/banners/{id:int}")]
    [HasPermission(Permissions.ManageEvents)]
    public async Task<IActionResult> DeleteBanner(int id, CancellationToken ct)
    {
        await events.DeleteBannerAsync(id, ct);
        return NoContent();
    }
}

/// <summary>Gallery Management (Module 7): photo &amp; video gallery, albums, uploads.</summary>
[Route("api/gallery")]
public class GalleryController(IGalleryService gallery) : ApiControllerBase
{
    /// <summary>Public gallery. fileType = Photo | Video.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<GalleryItemDto>>> List([FromQuery] GalleryQuery q, CancellationToken ct) => Ok(await gallery.ListAsync(q, publicOnly: true, ct));

    [HttpGet("photos")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<GalleryItemDto>>> Photos([FromQuery] GalleryQuery q, CancellationToken ct)
    {
        q.FileType = MediaType.Photo;
        return Ok(await gallery.ListAsync(q, publicOnly: true, ct));
    }

    [HttpGet("videos")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<GalleryItemDto>>> Videos([FromQuery] GalleryQuery q, CancellationToken ct)
    {
        q.FileType = MediaType.Video;
        return Ok(await gallery.ListAsync(q, publicOnly: true, ct));
    }

    [HttpGet("albums")]
    [AllowAnonymous]
    public async Task<ActionResult<IReadOnlyList<AlbumDto>>> Albums(CancellationToken ct) => Ok(await gallery.ListAlbumsAsync(publicOnly: true, ct));

    // ---------- Management ----------

    [HttpGet("manage")]
    [HasPermission(Permissions.ManageGallery)]
    public async Task<ActionResult<PagedResult<GalleryItemDto>>> Manage([FromQuery] GalleryQuery q, CancellationToken ct) => Ok(await gallery.ListAsync(q, publicOnly: false, ct));

    /// <summary>Upload a photo/video (multipart) or register a YouTube/Vimeo URL. Thumbnails are generated for photos.
    /// Homestay owners may upload media for their own homestay (set HomestayId).</summary>
    [HttpPost]
    [Authorize]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(110 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 110 * 1024 * 1024)]
    public async Task<ActionResult<GalleryItemDto>> Upload([FromForm] GalleryUploadRequest req, CancellationToken ct) => Ok(await gallery.UploadAsync(req, ct));

    [HttpPut("{id:int}")]
    [Authorize]
    public async Task<ActionResult<GalleryItemDto>> Update(int id, GalleryItemUpdateRequest req, CancellationToken ct) => Ok(await gallery.UpdateAsync(id, req, ct));

    [HttpDelete("{id:int}")]
    [Authorize]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await gallery.DeleteAsync(id, ct);
        return NoContent();
    }

    [HttpGet("albums/manage")]
    [HasPermission(Permissions.ManageGallery)]
    public async Task<ActionResult<IReadOnlyList<AlbumDto>>> ManageAlbums(CancellationToken ct) => Ok(await gallery.ListAlbumsAsync(publicOnly: false, ct));

    [HttpPost("albums")]
    [HasPermission(Permissions.ManageGallery)]
    public async Task<ActionResult<AlbumDto>> CreateAlbum(AlbumRequest req, CancellationToken ct) => Ok(await gallery.SaveAlbumAsync(null, req, ct));

    [HttpPut("albums/{id:int}")]
    [HasPermission(Permissions.ManageGallery)]
    public async Task<ActionResult<AlbumDto>> UpdateAlbum(int id, AlbumRequest req, CancellationToken ct) => Ok(await gallery.SaveAlbumAsync(id, req, ct));

    [HttpDelete("albums/{id:int}")]
    [HasPermission(Permissions.ManageGallery)]
    public async Task<IActionResult> DeleteAlbum(int id, CancellationToken ct)
    {
        await gallery.DeleteAlbumAsync(id, ct);
        return NoContent();
    }

    /// <summary>Generic image upload (cover images, banners, rich-text editor). folder e.g. destinations, homestays, banners.</summary>
    [HttpPost("/api/uploads/image")]
    [Authorize]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<ActionResult<UploadResult>> UploadImage(IFormFile file, [FromQuery] string folder = "images", CancellationToken ct = default) =>
        Ok(await gallery.UploadImageAsync(file, folder, ct));
}

/// <summary>Content Management (Module 8): news, notices, tourism articles, blogs, pages, downloads and settings.</summary>
[Route("api/content")]
public class ContentController(ICmsService cms) : ApiControllerBase
{
    /// <summary>Published posts. type = News | Notice | Article | Blog | Page.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<PostListItem>>> List([FromQuery] PostQuery q, CancellationToken ct) => Ok(await cms.ListAsync(q, publicOnly: true, ct));

    [HttpGet("{idOrSlug}")]
    [AllowAnonymous]
    public async Task<ActionResult<PostDetail>> Get(string idOrSlug, CancellationToken ct) => Ok(await cms.GetAsync(idOrSlug, publicOnly: true, ct));

    [HttpGet("manage")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<PagedResult<PostListItem>>> Manage([FromQuery] PostQuery q, CancellationToken ct) => Ok(await cms.ListAsync(q, publicOnly: false, ct));

    [HttpGet("manage/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<PostDetail>> ManageGet(int id, CancellationToken ct) => Ok(await cms.GetAsync(id.ToString(), publicOnly: false, ct));

    /// <summary>Create a post. Publishing requires the content-approval permission; otherwise it is queued for approval.</summary>
    [HttpPost]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<PostDetail>> Create(PostRequest req, CancellationToken ct) => Ok(await cms.SaveAsync(null, req, ct));

    [HttpPut("{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<ActionResult<PostDetail>> Update(int id, PostRequest req, CancellationToken ct) => Ok(await cms.SaveAsync(id, req, ct));

    [HttpDelete("{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        await cms.DeleteAsync(id, ct);
        return NoContent();
    }

    // ---------- Downloads ----------

    [HttpGet("/api/downloads")]
    [AllowAnonymous]
    public async Task<ActionResult<PagedResult<DownloadDto>>> Downloads([FromQuery] PageQuery q, [FromQuery] string? category, CancellationToken ct) =>
        Ok(await cms.ListDownloadsAsync(q, category, publicOnly: !User.IsInRole(Roles.SuperAdmin) && !User.HasClaim(AppClaimTypes.Permission, Permissions.ManageCms), ct));

    [HttpGet("/api/downloads/{id:int}/file")]
    [AllowAnonymous]
    public async Task<IActionResult> DownloadFile(int id, CancellationToken ct)
    {
        var (path, type, name) = await cms.GetDownloadFileAsync(id, ct);
        return PhysicalFile(path, type, name);
    }

    [HttpPost("/api/downloads")]
    [HasPermission(Permissions.ManageCms)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<ActionResult<DownloadDto>> UploadDownload([FromForm] DownloadUploadRequest req, CancellationToken ct) => Ok(await cms.UploadDownloadAsync(req, ct));

    [HttpDelete("/api/downloads/{id:int}")]
    [HasPermission(Permissions.ManageCms)]
    public async Task<IActionResult> DeleteDownload(int id, CancellationToken ct)
    {
        await cms.DeleteDownloadAsync(id, ct);
        return NoContent();
    }

    // ---------- Settings ----------

    /// <summary>Public site settings (name, contact, social links, map defaults, SEO).</summary>
    [HttpGet("/api/settings/public")]
    [AllowAnonymous, OutputCache(Duration = 60)]
    public async Task<ActionResult<IReadOnlyList<SettingDto>>> PublicSettings(CancellationToken ct) => Ok(await cms.GetSettingsAsync(publicOnly: true, ct));

    [HttpGet("/api/settings")]
    [HasPermission(Permissions.ManageSettings)]
    public async Task<ActionResult<IReadOnlyList<SettingDto>>> Settings(CancellationToken ct) => Ok(await cms.GetSettingsAsync(publicOnly: false, ct));

    [HttpPut("/api/settings")]
    [HasPermission(Permissions.ManageSettings)]
    public async Task<IActionResult> UpdateSettings(UpdateSettingsRequest req, CancellationToken ct)
    {
        await cms.UpdateSettingsAsync(req.Values, ct);
        return NoContent();
    }
}

/// <summary>System administration: backups and health.</summary>
[Route("api/system")]
public class SystemController(IBackupService backups) : ApiControllerBase
{
    [HttpGet("backups")]
    [HasPermission(Permissions.ManageBackups)]
    public ActionResult<IReadOnlyList<BackupFileInfo>> ListBackups() => Ok(backups.ListBackups());

    /// <summary>Run an on-demand backup. kind = Full | Differential | Archive.</summary>
    [HttpPost("backups")]
    [HasPermission(Permissions.ManageBackups)]
    public async Task<ActionResult<BackupFileInfo>> RunBackup([FromQuery] BackupKind kind = BackupKind.Full, CancellationToken ct = default) =>
        Ok(await backups.RunBackupAsync(kind, ct));

    /// <summary>Enumerations used by the frontend (statuses, categories, etc.).</summary>
    [HttpGet("lookups")]
    [AllowAnonymous, OutputCache(Duration = 3600)]
    public IActionResult Lookups() => Ok(new
    {
        destinationCategories = Names<DestinationCategory>(),
        contentStatuses = Names<ContentStatus>(),
        homestayStatuses = Names<HomestayStatus>(),
        roomStatuses = Names<RoomStatus>(),
        bookingStatuses = Names<BookingStatus>(),
        paymentStatuses = Names<PaymentStatus>(),
        reviewStatuses = Names<ReviewStatus>(),
        inquiryStatuses = Names<InquiryStatus>(),
        complaintCategories = Names<ComplaintCategory>(),
        complaintPriorities = Names<ComplaintPriority>(),
        complaintStatuses = Names<ComplaintStatus>(),
        departments = Names<Department>(),
        eventTypes = Names<EventType>(),
        mediaTypes = Names<MediaType>(),
        postTypes = Names<PostType>(),
        localProductTypes = Names<LocalProductType>(),
        transportModes = Names<TransportMode>(),
        emergencyCategories = Names<EmergencyCategory>(),
        roles = Roles.All
    });

    private static object Names<T>() where T : struct, Enum => Enum.GetValues<T>().Select(v => new { value = Convert.ToInt32(v), name = v.ToString() });
}
