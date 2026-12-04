using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Files;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IGalleryService
{
    Task<PagedResult<GalleryItemDto>> ListAsync(GalleryQuery q, bool publicOnly, CancellationToken ct = default);
    Task<GalleryItemDto> UploadAsync(GalleryUploadRequest req, CancellationToken ct = default);
    Task<GalleryItemDto> UpdateAsync(int id, GalleryItemUpdateRequest req, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<AlbumDto>> ListAlbumsAsync(bool publicOnly, CancellationToken ct = default);
    Task<AlbumDto> SaveAlbumAsync(int? id, AlbumRequest req, CancellationToken ct = default);
    Task DeleteAlbumAsync(int id, CancellationToken ct = default);

    Task<UploadResult> UploadImageAsync(IFormFile file, string folder, CancellationToken ct = default);
}

/// <summary>Gallery Management (Module 7): photo/video upload, albums, thumbnails.</summary>
public class GalleryService(
    TourismDbContext db,
    IFileStorageService files,
    ICurrentUser currentUser,
    ILogger<GalleryService> logger) : IGalleryService
{
    public static MediaDto ToMediaDto(GalleryItem m) => new(m.Id, m.FileType, m.FilePath, m.ThumbnailPath, m.VideoUrl, m.Caption, m.CaptionNepali);

    private static GalleryItemDto ToDto(GalleryItem g) => new(g.Id, g.FileType, g.FilePath, g.ThumbnailPath, g.VideoUrl, g.Caption,
        g.CaptionNepali, g.DisplayOrder, g.IsPublished, g.FileSize, g.AlbumId, g.DestinationId, g.HomestayId, g.EventId, g.CreatedAt);

    public async Task<PagedResult<GalleryItemDto>> ListAsync(GalleryQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = db.GalleryItems.AsNoTracking();
        if (publicOnly)
            query = query.Where(g => g.IsPublished && (g.AlbumId == null || g.Album!.IsPublished) &&
                                     (g.HomestayId == null || g.Homestay!.Status == HomestayStatus.Approved) &&
                                     (g.DestinationId == null || g.Destination!.Status == ContentStatus.Published));
        if (q.FileType.HasValue) query = query.Where(g => g.FileType == q.FileType);
        if (q.AlbumId.HasValue) query = query.Where(g => g.AlbumId == q.AlbumId);
        if (q.DestinationId.HasValue) query = query.Where(g => g.DestinationId == q.DestinationId);
        if (q.HomestayId.HasValue) query = query.Where(g => g.HomestayId == q.HomestayId);
        if (q.EventId.HasValue) query = query.Where(g => g.EventId == q.EventId);
        if (!string.IsNullOrWhiteSpace(q.Search)) query = query.Where(g => g.Caption != null && g.Caption.Contains(q.Search));

        var page = await query.OrderBy(g => g.DisplayOrder).ThenByDescending(g => g.CreatedAt).ToPagedAsync(q, ct);
        return new PagedResult<GalleryItemDto> { Items = page.Items.Select(ToDto).ToList(), Page = page.Page, PageSize = page.PageSize, TotalCount = page.TotalCount };
    }

    public async Task<GalleryItemDto> UploadAsync(GalleryUploadRequest r, CancellationToken ct = default)
    {
        await EnsureCanAttachAsync(r.HomestayId, ct);
        if (r.File == null && string.IsNullOrWhiteSpace(r.VideoUrl))
            throw new ValidationException("File", "Upload a file or provide a video URL.");
        if (r.AlbumId is int aid && !await db.GalleryAlbums.AnyAsync(a => a.Id == aid, ct))
            throw new ValidationException(nameof(r.AlbumId), "Album not found.");

        var item = new GalleryItem
        {
            FileType = r.FileType,
            Caption = r.Caption,
            CaptionNepali = r.CaptionNepali,
            DisplayOrder = r.DisplayOrder,
            AlbumId = r.AlbumId,
            DestinationId = r.DestinationId,
            HomestayId = r.HomestayId,
            EventId = r.EventId
        };

        if (r.File != null)
        {
            var category = r.FileType == MediaType.Photo ? FileCategory.Image : FileCategory.Video;
            var stored = await files.SaveAsync(r.File, category, "gallery", createThumbnail: category == FileCategory.Image, ct);
            item.FilePath = stored.Url;
            item.ThumbnailPath = stored.ThumbnailUrl;
            item.FileSize = stored.Size;
        }
        else
        {
            if (r.FileType != MediaType.Video) throw new ValidationException(nameof(r.VideoUrl), "A video URL can only be used for videos.");
            item.VideoUrl = NormalizeVideoUrl(r.VideoUrl!);
            item.ThumbnailPath = YouTubeThumbnail(item.VideoUrl);
        }

        db.GalleryItems.Add(item);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Gallery item {ItemId} ({FileType}, {SizeKb:N0} KB, source: {Source}) uploaded by user {UserId} (album {AlbumId}, homestay {HomestayId})",
            item.Id, item.FileType, (item.FileSize) / 1024.0, r.File != null ? "file" : "video-url", currentUser.UserId, item.AlbumId, item.HomestayId);
        return ToDto(item);
    }

    public async Task<GalleryItemDto> UpdateAsync(int id, GalleryItemUpdateRequest r, CancellationToken ct = default)
    {
        var item = await db.GalleryItems.FirstOrDefaultAsync(g => g.Id == id, ct) ?? throw new NotFoundException("Gallery item", id);
        await EnsureCanAttachAsync(item.HomestayId, ct);
        item.Caption = r.Caption;
        item.CaptionNepali = r.CaptionNepali;
        item.DisplayOrder = r.DisplayOrder;
        item.IsPublished = r.IsPublished;
        item.AlbumId = r.AlbumId;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Gallery item {ItemId} updated by user {UserId} (published: {IsPublished})", id, currentUser.UserId, r.IsPublished);
        return ToDto(item);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var item = await db.GalleryItems.FirstOrDefaultAsync(g => g.Id == id, ct) ?? throw new NotFoundException("Gallery item", id);
        await EnsureCanAttachAsync(item.HomestayId, ct);
        db.GalleryItems.Remove(item);
        await db.SaveChangesAsync(ct);
        files.Delete(item.FilePath);
        files.Delete(item.ThumbnailPath);
        logger.LogInformation("Gallery item {ItemId} deleted by user {UserId}", id, currentUser.UserId);
    }

    public async Task<IReadOnlyList<AlbumDto>> ListAlbumsAsync(bool publicOnly, CancellationToken ct = default)
    {
        var q = db.GalleryAlbums.AsNoTracking();
        if (publicOnly) q = q.Where(a => a.IsPublished);
        return await q.OrderBy(a => a.DisplayOrder).ThenBy(a => a.Name)
            .Select(a => new AlbumDto(a.Id, a.Name, a.NameNepali, a.Description,
                a.CoverImage ?? a.Items.Where(i => i.IsPublished && i.FileType == MediaType.Photo).OrderBy(i => i.DisplayOrder).Select(i => i.ThumbnailPath ?? i.FilePath).FirstOrDefault(),
                a.DisplayOrder, a.IsPublished,
                a.Items.Count(i => i.FileType == MediaType.Photo && (!publicOnly || i.IsPublished)),
                a.Items.Count(i => i.FileType == MediaType.Video && (!publicOnly || i.IsPublished))))
            .ToListAsync(ct);
    }

    public async Task<AlbumDto> SaveAlbumAsync(int? id, AlbumRequest r, CancellationToken ct = default)
    {
        GalleryAlbum a;
        if (id is int existing) a = await db.GalleryAlbums.FirstOrDefaultAsync(x => x.Id == existing, ct) ?? throw new NotFoundException("Album", existing);
        else { a = new GalleryAlbum(); db.GalleryAlbums.Add(a); }
        a.Name = r.Name.Trim();
        a.NameNepali = r.NameNepali;
        a.Description = r.Description;
        a.CoverImage = r.CoverImage;
        a.DisplayOrder = r.DisplayOrder;
        a.IsPublished = r.IsPublished;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Album {AlbumId} {Action} by user {UserId}", a.Id, id is null ? "created" : "updated", currentUser.UserId);
        return (await ListAlbumsAsync(false, ct)).First(x => x.Id == a.Id);
    }

    public async Task DeleteAlbumAsync(int id, CancellationToken ct = default)
    {
        var a = await db.GalleryAlbums.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Album", id);
        // Items remain in the general gallery
        await db.GalleryItems.Where(i => i.AlbumId == id).ExecuteUpdateAsync(s => s.SetProperty(i => i.AlbumId, (int?)null), ct);
        db.GalleryAlbums.Remove(a);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Album {AlbumId} deleted by user {UserId}; its items were kept in the general gallery", id, currentUser.UserId);
    }

    /// <summary>Generic image upload for cover images, banners, rich-text editors, etc.</summary>
    public async Task<UploadResult> UploadImageAsync(IFormFile file, string folder, CancellationToken ct = default)
    {
        var stored = await files.SaveAsync(file, FileCategory.Image, folder, createThumbnail: true, ct);
        logger.LogInformation("Image uploaded to folder {Folder} by user {UserId} ({SizeKb:N0} KB, {ContentType})",
            folder, currentUser.UserId, stored.Size / 1024.0, stored.ContentType);
        return new UploadResult(stored.Url, stored.ThumbnailUrl, stored.OriginalName, stored.ContentType, stored.Size);
    }

    // ------------------------------------------------------------------

    /// <summary>Homestay owners may attach media to their own homestay; everything else needs gallery permission.</summary>
    private async Task EnsureCanAttachAsync(int? homestayId, CancellationToken ct)
    {
        if (currentUser.HasPermission(Permissions.ManageGallery)) return;
        if (homestayId is int hid && currentUser.UserId is int uid &&
            await db.Homestays.AnyAsync(h => h.Id == hid && h.OwnerUserId == uid, ct))
            return;
        logger.LogWarning("User {UserId} tried to manage gallery media without permission (homestay {HomestayId})", currentUser.UserId, homestayId);
        throw new ForbiddenException("You can only manage media of your own homestay.");
    }

    private static string NormalizeVideoUrl(string url)
    {
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
            throw new ValidationException("VideoUrl", "Video URL must be an absolute https URL.");
        var host = uri.Host.ToLowerInvariant();
        string? youtubeId = null;
        if (host is "youtu.be") youtubeId = uri.AbsolutePath.Trim('/');
        else if (host.EndsWith("youtube.com"))
        {
            var query = System.Web.HttpUtility.ParseQueryString(uri.Query);
            youtubeId = query["v"] ?? (uri.AbsolutePath.StartsWith("/embed/") ? uri.AbsolutePath[7..] : null);
        }
        if (youtubeId != null) return $"https://www.youtube.com/embed/{Uri.EscapeDataString(youtubeId)}";
        if (host.EndsWith("vimeo.com")) return uri.ToString();
        throw new ValidationException("VideoUrl", "Only YouTube and Vimeo links are supported.");
    }

    private static string? YouTubeThumbnail(string embedUrl) =>
        embedUrl.StartsWith("https://www.youtube.com/embed/")
            ? $"https://img.youtube.com/vi/{embedUrl["https://www.youtube.com/embed/".Length..]}/hqdefault.jpg"
            : null;
}