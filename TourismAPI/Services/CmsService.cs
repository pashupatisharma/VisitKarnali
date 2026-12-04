using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Files;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface ICmsService
{
    Task<PagedResult<PostListItem>> ListAsync(PostQuery q, bool publicOnly, CancellationToken ct = default);
    Task<PostDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default);
    Task<PostDetail> SaveAsync(int? id, PostRequest req, CancellationToken ct = default);
    Task DeleteAsync(int id, CancellationToken ct = default);

    Task<PagedResult<DownloadDto>> ListDownloadsAsync(PageQuery q, string? category, bool publicOnly, CancellationToken ct = default);
    Task<DownloadDto> UploadDownloadAsync(DownloadUploadRequest req, CancellationToken ct = default);
    Task<(string PhysicalPath, string ContentType, string FileName)> GetDownloadFileAsync(int id, CancellationToken ct = default);
    Task DeleteDownloadAsync(int id, CancellationToken ct = default);

    Task<IReadOnlyList<SettingDto>> GetSettingsAsync(bool publicOnly, CancellationToken ct = default);
    Task UpdateSettingsAsync(Dictionary<string, string?> values, CancellationToken ct = default);
}

/// <summary>Content Management (Module 8): news, notices, articles, blogs, pages, downloads and site settings.</summary>
public class CmsService(
    TourismDbContext db,
    IHtmlSanitizerService sanitizer,
    IFileStorageService files,
    ICurrentUser currentUser,
    ILogger<CmsService> logger) : ICmsService
{
    public async Task<PagedResult<PostListItem>> ListAsync(PostQuery q, bool publicOnly, CancellationToken ct = default)
    {
        var query = db.ContentPosts.AsNoTracking();
        if (publicOnly)
        {
            var now = DateTime.UtcNow;
            query = query.Where(p => p.Status == ContentStatus.Published && (p.PublishedAt == null || p.PublishedAt <= now));
        }
        else if (q.Status.HasValue) query = query.Where(p => p.Status == q.Status);
        if (q.Type.HasValue) query = query.Where(p => p.PostType == q.Type);
        // Static CMS pages (about, privacy, …) are not news items – keep them out of public listings
        else if (publicOnly) query = query.Where(p => p.PostType != PostType.Page);
        if (!string.IsNullOrWhiteSpace(q.Tag)) query = query.Where(p => p.Tags != null && p.Tags.Contains(q.Tag));
        if (!string.IsNullOrWhiteSpace(q.Search))
            query = query.Where(p => p.Title.Contains(q.Search) || (p.TitleNepali != null && p.TitleNepali.Contains(q.Search)) || (p.Summary != null && p.Summary.Contains(q.Search)));

        return await query.OrderByDescending(p => p.IsPinned).ThenByDescending(p => p.PublishedAt ?? p.CreatedAt)
            .Select(p => new PostListItem(p.Id, p.PostType, p.Title, p.TitleNepali, p.Slug, p.Summary, p.Image, p.Author, p.Status, p.PublishedAt, p.IsPinned, p.ViewCount))
            .ToPagedAsync(q, ct);
    }

    public async Task<PostDetail> GetAsync(string idOrSlug, bool publicOnly, CancellationToken ct = default)
    {
        var p = int.TryParse(idOrSlug, out var id)
            ? await db.ContentPosts.FirstOrDefaultAsync(x => x.Id == id, ct)
            : await db.ContentPosts.FirstOrDefaultAsync(x => x.Slug == idOrSlug, ct);
        if (p == null || (publicOnly && (p.Status != ContentStatus.Published || p.PublishedAt > DateTime.UtcNow)))
            throw new NotFoundException("Post", idOrSlug);
        if (publicOnly)
        {
            p.ViewCount++;
            await db.SaveChangesAsync(ct);
        }
        return ToDetail(p);
    }

    public async Task<PostDetail> SaveAsync(int? id, PostRequest r, CancellationToken ct = default)
    {
        ContentPost p;
        if (id is int existing)
            p = await db.ContentPosts.FirstOrDefaultAsync(x => x.Id == existing, ct) ?? throw new NotFoundException("Post", existing);
        else
        {
            p = new ContentPost();
            db.ContentPosts.Add(p);
        }

        var desiredSlug = string.IsNullOrWhiteSpace(r.Slug) ? (p.Slug.Length > 0 ? p.Slug : r.Title) : r.Slug;
        if (p.Slug != Slug.Generate(desiredSlug) || p.Slug.Length == 0)
            p.Slug = await Slug.UniqueAsync(desiredSlug, s => db.ContentPosts.IgnoreQueryFilters().AnyAsync(x => x.Slug == s && x.Id != p.Id, ct));

        p.PostType = r.PostType;
        p.Title = r.Title.Trim();
        p.TitleNepali = r.TitleNepali?.Trim();
        p.Summary = r.Summary;
        p.Body = sanitizer.Sanitize(r.Body);
        p.BodyNepali = sanitizer.Sanitize(r.BodyNepali);
        p.Image = r.Image;
        p.Author = r.Author;
        p.Tags = r.Tags is { Count: > 0 } ? string.Join(',', r.Tags.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct()) : null;
        p.IsPinned = r.IsPinned;
        p.MetaTitle = r.MetaTitle;
        p.MetaDescription = r.MetaDescription;

        var status = r.Status;
        if (status == ContentStatus.Published && !currentUser.HasPermission(Permissions.ApproveContent))
            status = ContentStatus.PendingApproval;
        if (status == ContentStatus.Published && p.Status != ContentStatus.Published)
            p.PublishedAt = r.PublishedAt ?? DateTime.UtcNow;
        else if (r.PublishedAt.HasValue)
            p.PublishedAt = r.PublishedAt;
        p.Status = status;

        await db.SaveChangesAsync(ct);
        logger.LogInformation("Post {PostId} ({PostType}) {Action} by user {UserId} (status {Status}{Downgraded})",
            p.Id, p.PostType, id is null ? "created" : "updated", currentUser.UserId, p.Status,
            r.Status != status ? $", requested {r.Status} but approval permission is required" : "");
        return ToDetail(p);
    }

    public async Task DeleteAsync(int id, CancellationToken ct = default)
    {
        var p = await db.ContentPosts.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Post", id);
        db.ContentPosts.Remove(p);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Post {PostId} deleted by user {UserId}", id, currentUser.UserId);
    }

    // ---------------- Downloads ----------------

    public async Task<PagedResult<DownloadDto>> ListDownloadsAsync(PageQuery q, string? category, bool publicOnly, CancellationToken ct = default)
    {
        var query = db.DownloadFiles.AsNoTracking();
        if (publicOnly) query = query.Where(d => d.IsPublished);
        if (!string.IsNullOrWhiteSpace(category)) query = query.Where(d => d.Category == category);
        if (!string.IsNullOrWhiteSpace(q.Search)) query = query.Where(d => d.Title.Contains(q.Search));
        return await query.OrderByDescending(d => d.CreatedAt)
            .Select(d => new DownloadDto(d.Id, d.Title, d.TitleNepali, d.Category, $"/api/downloads/{d.Id}/file", d.OriginalFileName, d.ContentType, d.FileSize, d.DownloadCount, d.IsPublished, d.CreatedAt))
            .ToPagedAsync(q, ct);
    }

    public async Task<DownloadDto> UploadDownloadAsync(DownloadUploadRequest r, CancellationToken ct = default)
    {
        var stored = await files.SaveAsync(r.File, FileCategory.Document, "downloads", ct: ct, isPrivate: true);
        var d = new DownloadFile
        {
            Title = r.Title.Trim(),
            TitleNepali = r.TitleNepali,
            Category = r.Category,
            FilePath = stored.Url,
            OriginalFileName = stored.OriginalName,
            ContentType = stored.ContentType,
            FileSize = stored.Size,
            IsPublished = r.IsPublished
        };
        db.DownloadFiles.Add(d);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Download {DownloadId} uploaded by user {UserId} ({ContentType}, {SizeKb:N0} KB, published: {IsPublished})",
            d.Id, currentUser.UserId, d.ContentType, d.FileSize / 1024.0, d.IsPublished);
        return new DownloadDto(d.Id, d.Title, d.TitleNepali, d.Category, $"/api/downloads/{d.Id}/file", d.OriginalFileName, d.ContentType, d.FileSize, 0, d.IsPublished, d.CreatedAt);
    }

    public async Task<(string PhysicalPath, string ContentType, string FileName)> GetDownloadFileAsync(int id, CancellationToken ct = default)
    {
        var isStaff = currentUser.IsStaff;
        var d = await db.DownloadFiles.FirstOrDefaultAsync(x => x.Id == id && (x.IsPublished || isStaff), ct)
                ?? throw new NotFoundException("Download", id);
        var path = files.GetPhysicalPath(d.FilePath);
        if (path == null || !File.Exists(path))
        {
            logger.LogError("Download {DownloadId} is registered but its file is missing on disk", id);
            throw new NotFoundException("File", id);
        }
        await db.DownloadFiles.Where(x => x.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.DownloadCount, x => x.DownloadCount + 1), ct);
        logger.LogDebug("Download {DownloadId} served", id);
        return (path, d.ContentType, d.OriginalFileName);
    }

    public async Task DeleteDownloadAsync(int id, CancellationToken ct = default)
    {
        var d = await db.DownloadFiles.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Download", id);
        db.DownloadFiles.Remove(d);
        await db.SaveChangesAsync(ct);
        files.Delete(d.FilePath);
        logger.LogInformation("Download {DownloadId} deleted by user {UserId}", id, currentUser.UserId);
    }

    // ---------------- Settings ----------------

    public async Task<IReadOnlyList<SettingDto>> GetSettingsAsync(bool publicOnly, CancellationToken ct = default)
    {
        var q = db.SiteSettings.AsNoTracking();
        if (publicOnly) q = q.Where(s => s.IsPublic);
        return await q.OrderBy(s => s.Group).ThenBy(s => s.Key).Select(s => new SettingDto(s.Key, s.Value, s.Group, s.IsPublic)).ToListAsync(ct);
    }

    public async Task UpdateSettingsAsync(Dictionary<string, string?> values, CancellationToken ct = default)
    {
        var keys = values.Keys.ToList();
        var existing = await db.SiteSettings.Where(s => keys.Contains(s.Key)).ToDictionaryAsync(s => s.Key, ct);
        var unknown = keys.Where(k => !existing.ContainsKey(k)).ToList();
        if (unknown.Count > 0) throw new ValidationException("Values", $"Unknown setting key(s): {string.Join(", ", unknown)}");
        foreach (var (k, v) in values) existing[k].Value = v;
        await db.SaveChangesAsync(ct);
        // Only the keys are logged – setting values can be contact details or other sensitive data
        logger.LogInformation("Site settings updated by user {UserId}: {Keys}", currentUser.UserId, string.Join(", ", keys));
    }

    private static PostDetail ToDetail(ContentPost p) => new(p.Id, p.PostType, p.Title, p.TitleNepali, p.Slug, p.Summary, p.Body, p.BodyNepali,
        p.Image, p.Author, string.IsNullOrEmpty(p.Tags) ? [] : p.Tags.Split(','), p.Status, p.PublishedAt, p.IsPinned, p.ViewCount,
        p.MetaTitle, p.MetaDescription, p.CreatedAt, p.UpdatedAt);
}