using Microsoft.Extensions.Options;
using SkiaSharp;
using TourismAPI.Common;

namespace TourismAPI.Infrastructure.Files;

public class FileStorageSettings
{
    public const string Section = "FileStorage";
    /// <summary>Root folder for uploads. Relative paths resolve against the content root.</summary>
    public string RootPath { get; set; } = "wwwroot/uploads";
    /// <summary>Public URL prefix the files are served under.</summary>
    public string RequestPath { get; set; } = "/uploads";
    /// <summary>Folder for non-public files (downloads, complaint attachments, ownership documents). Never served statically.</summary>
    public string PrivateRootPath { get; set; } = "App_Data/private";
    public long MaxImageBytes { get; set; } = 5 * 1024 * 1024;
    public long MaxVideoBytes { get; set; } = 100 * 1024 * 1024;
    public long MaxDocumentBytes { get; set; } = 10 * 1024 * 1024;
    public int ThumbnailWidth { get; set; } = 400;
}

public enum FileCategory { Image, Video, Document }

public record StoredFile(string Url, string? ThumbnailUrl, string OriginalName, string ContentType, long Size);

public interface IFileStorageService
{
    Task<StoredFile> SaveAsync(IFormFile file, FileCategory category, string folder, bool createThumbnail = false, CancellationToken ct = default, bool isPrivate = false);
    void Delete(string? url);
    string? GetPhysicalPath(string url);
}

/// <summary>
/// Stores uploads on disk with defences against malicious uploads (Chapter 14.5):
/// extension allow-list, size limits, magic-byte signature check, random file names,
/// and path-traversal protection. Images are re-encoded which strips embedded payloads/EXIF.
/// </summary>
public class FileStorageService(IOptions<FileStorageSettings> options, IWebHostEnvironment env, ILogger<FileStorageService> logger)
    : IFileStorageService
{
    private readonly FileStorageSettings _s = options.Value;

    private static readonly Dictionary<string, (FileCategory Cat, string Mime, byte[][] Signatures)> Allowed =
        new(StringComparer.OrdinalIgnoreCase)
        {
            [".jpg"] = (FileCategory.Image, "image/jpeg", [[0xFF, 0xD8, 0xFF]]),
            [".jpeg"] = (FileCategory.Image, "image/jpeg", [[0xFF, 0xD8, 0xFF]]),
            [".png"] = (FileCategory.Image, "image/png", [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]]),
            [".gif"] = (FileCategory.Image, "image/gif", [[0x47, 0x49, 0x46, 0x38]]),
            [".webp"] = (FileCategory.Image, "image/webp", [[0x52, 0x49, 0x46, 0x46]]),
            [".mp4"] = (FileCategory.Video, "video/mp4", []),   // ftyp box at offset 4 – checked separately
            [".webm"] = (FileCategory.Video, "video/webm", [[0x1A, 0x45, 0xDF, 0xA3]]),
            [".pdf"] = (FileCategory.Document, "application/pdf", [[0x25, 0x50, 0x44, 0x46]]),
            [".docx"] = (FileCategory.Document, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", [[0x50, 0x4B, 0x03, 0x04]]),
            [".xlsx"] = (FileCategory.Document, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", [[0x50, 0x4B, 0x03, 0x04]]),
            [".doc"] = (FileCategory.Document, "application/msword", [[0xD0, 0xCF, 0x11, 0xE0]]),
            [".xls"] = (FileCategory.Document, "application/vnd.ms-excel", [[0xD0, 0xCF, 0x11, 0xE0]]),
        };

    private const string PrivatePrefix = "private:/";
    private string Root => Resolve(_s.RootPath);
    private string PrivateRoot => Resolve(_s.PrivateRootPath);
    private string Resolve(string p) => Path.GetFullPath(Path.IsPathRooted(p) ? p : Path.Combine(env.ContentRootPath, p));

    public async Task<StoredFile> SaveAsync(IFormFile file, FileCategory category, string folder, bool createThumbnail = false, CancellationToken ct = default, bool isPrivate = false)
    {
        if (file == null || file.Length == 0)
            throw new ValidationException("file", "A non-empty file is required.");

        // Only the extension is logged below – the original file name is user-controlled and may contain personal data
        var ext = Path.GetExtension(file.FileName);
        if (!Allowed.TryGetValue(ext, out var rule) || rule.Cat != category)
        {
            logger.LogWarning("Upload rejected: extension '{Extension}' is not allowed for {Category} uploads (folder {Folder}, {SizeKb:N0} KB)",
                ext, category, folder, file.Length / 1024.0);
            throw new ValidationException("file", $"File type '{ext}' is not allowed for {category.ToString().ToLower()} uploads.");
        }

        var max = category switch
        {
            FileCategory.Image => _s.MaxImageBytes,
            FileCategory.Video => _s.MaxVideoBytes,
            _ => _s.MaxDocumentBytes
        };
        if (file.Length > max)
        {
            logger.LogWarning("Upload rejected: {SizeMb:N1} MB exceeds the {MaxMb} MB limit for {Category} uploads (folder {Folder})",
                file.Length / 1048576.0, max / 1024 / 1024, category, folder);
            throw new ValidationException("file", $"File exceeds the maximum size of {max / 1024 / 1024} MB.");
        }

        await using var input = file.OpenReadStream();
        var header = new byte[16];
        var read = await input.ReadAtLeastAsync(header, header.Length, throwOnEndOfStream: false, ct);
        if (!SignatureMatches(ext, rule.Signatures, header.AsSpan(0, read)))
        {
            // Strongest "someone is probing the upload endpoint" signal: the content does not match the claimed type
            logger.LogWarning("Upload rejected: content does not match extension '{Extension}' (folder {Folder}, {SizeKb:N0} KB)",
                ext, folder, file.Length / 1024.0);
            throw new ValidationException("file", "File content does not match its extension.");
        }
        input.Position = 0;

        var safeFolder = SanitizeFolder(folder);
        var root = isPrivate ? PrivateRoot : Root;
        var dir = Path.Combine(root, safeFolder, DateTime.UtcNow.ToString("yyyy-MM"));
        Directory.CreateDirectory(dir);
        var baseName = Guid.NewGuid().ToString("N");
        var fileName = baseName + ext.ToLowerInvariant();
        var fullPath = Path.Combine(dir, fileName);
        EnsureInside(root, fullPath);

        string? thumbUrl = null;
        if (category == FileCategory.Image)
        {
            // Decode + re-encode: rejects non-images and strips metadata / appended payloads
            using var ms = new MemoryStream();
            await input.CopyToAsync(ms, ct);
            ms.Position = 0;
            var decoded = SKBitmap.Decode(ms);
            if (decoded == null)
            {
                logger.LogWarning("Upload rejected: image with extension '{Extension}' could not be decoded (folder {Folder})", ext, folder);
                throw new ValidationException("file", "The image could not be decoded.");
            }
            using var bitmap = decoded;
            var format = ext.Equals(".png", StringComparison.OrdinalIgnoreCase) || ext.Equals(".gif", StringComparison.OrdinalIgnoreCase)
                ? SKEncodedImageFormat.Png : ext.Equals(".webp", StringComparison.OrdinalIgnoreCase) ? SKEncodedImageFormat.Webp : SKEncodedImageFormat.Jpeg;
            if (format == SKEncodedImageFormat.Png && !ext.Equals(".png", StringComparison.OrdinalIgnoreCase))
            {
                fileName = baseName + ".png";
                fullPath = Path.Combine(dir, fileName);
            }
            await WriteImageAsync(bitmap, format, fullPath, ct);

            if (createThumbnail)
            {
                var thumbName = baseName + "_thumb.jpg";
                var ratio = (float)_s.ThumbnailWidth / bitmap.Width;
                var w = Math.Min(_s.ThumbnailWidth, bitmap.Width);
                var h = ratio < 1 ? Math.Max(1, (int)(bitmap.Height * ratio)) : bitmap.Height;
                using var thumb = bitmap.Resize(new SKImageInfo(w, h), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
                if (thumb != null)
                {
                    await WriteImageAsync(thumb, SKEncodedImageFormat.Jpeg, Path.Combine(dir, thumbName), ct);
                    thumbUrl = ToUrl(root, Path.Combine(dir, thumbName), isPrivate);
                }
                else
                {
                    logger.LogWarning("Thumbnail could not be created for uploaded image {FileName}", fileName);
                }
            }
        }
        else
        {
            await using var output = File.Create(fullPath);
            await input.CopyToAsync(output, ct);
        }

        var info = new FileInfo(fullPath);
        logger.LogInformation("File saved: {Category} in {Folder} ({SizeKb:N0} KB, private: {IsPrivate}, thumbnail: {HasThumbnail}) as {FileName}",
            category, safeFolder, info.Length / 1024.0, isPrivate, thumbUrl != null, fileName);
        return new StoredFile(ToUrl(root, fullPath, isPrivate), thumbUrl, Path.GetFileName(file.FileName), rule.Mime, info.Length);
    }

    public void Delete(string? url)
    {
        var path = GetPhysicalPath(url ?? "");
        if (path == null) return;
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
                logger.LogInformation("File deleted: {FileName}", Path.GetFileName(path));
            }
        }
        catch (IOException ex)
        {
            logger.LogWarning(ex, "Could not delete file {Path}", path);
        }
    }

    public string? GetPhysicalPath(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        string root, relative;
        if (url.StartsWith(PrivatePrefix, StringComparison.Ordinal))
        {
            root = PrivateRoot;
            relative = url[PrivatePrefix.Length..];
        }
        else if (url.StartsWith(_s.RequestPath + "/", StringComparison.OrdinalIgnoreCase))
        {
            root = Root;
            relative = url[(_s.RequestPath.Length + 1)..];
        }
        else return null;

        var full = Path.GetFullPath(Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar)));
        if (full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return full;

        // A stored URL resolving outside the storage root means a tampered value or a path-traversal attempt
        logger.LogWarning("Blocked file path that resolves outside the storage root: {Url}", url);
        return null;
    }

    private static async Task WriteImageAsync(SKBitmap bitmap, SKEncodedImageFormat format, string path, CancellationToken ct)
    {
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, 85) ?? image.Encode(SKEncodedImageFormat.Png, 100);
        await using var fs = File.Create(path);
        data.SaveTo(fs);
        await fs.FlushAsync(ct);
    }

    private static bool SignatureMatches(string ext, byte[][] signatures, ReadOnlySpan<byte> header)
    {
        if (ext.Equals(".mp4", StringComparison.OrdinalIgnoreCase))
            return header.Length >= 8 && header[4] == 'f' && header[5] == 't' && header[6] == 'y' && header[7] == 'p';
        foreach (var sig in signatures)
            if (header.Length >= sig.Length && header[..sig.Length].SequenceEqual(sig))
                return true;
        return false;
    }

    private static string SanitizeFolder(string folder)
    {
        var clean = new string(folder.Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
        return string.IsNullOrEmpty(clean) ? "misc" : clean.ToLowerInvariant();
    }

    private void EnsureInside(string root, string fullPath)
    {
        if (!Path.GetFullPath(fullPath).StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
        {
            logger.LogWarning("Upload blocked: target path resolves outside the storage root");
            throw new AppException("Invalid upload path.");
        }
    }

    /// <summary>Public files map to "/uploads/..."; private files to "private:/..." (served only via authorised endpoints).</summary>
    private string ToUrl(string root, string fullPath, bool isPrivate)
    {
        var relative = Path.GetRelativePath(root, fullPath).Replace(Path.DirectorySeparatorChar, '/');
        return isPrivate ? PrivatePrefix + relative : $"{_s.RequestPath}/{relative}";
    }
}