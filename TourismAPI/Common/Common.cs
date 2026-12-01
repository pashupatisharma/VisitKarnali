using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace TourismAPI.Common;

public class PagedResult<T>
{
    public IReadOnlyList<T> Items { get; init; } = [];
    public int Page { get; init; }
    public int PageSize { get; init; }
    public int TotalCount { get; init; }
    public int TotalPages => PageSize == 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);
}

public class PageQuery
{
    private int _page = 1;
    private int _pageSize = 20;

    public int Page { get => _page; set => _page = value < 1 ? 1 : value; }
    public int PageSize { get => _pageSize; set => _pageSize = value is < 1 ? 20 : Math.Min(value, 100); }
    public string? Search { get; set; }
}

public static class QueryableExtensions
{
    public static async Task<PagedResult<T>> ToPagedAsync<T>(this IQueryable<T> query, PageQuery q, CancellationToken ct = default)
    {
        var total = await query.CountAsync(ct);
        var items = await query.Skip((q.Page - 1) * q.PageSize).Take(q.PageSize).ToListAsync(ct);
        return new PagedResult<T> { Items = items, Page = q.Page, PageSize = q.PageSize, TotalCount = total };
    }
}

// ---------- Exceptions mapped to HTTP status codes by the exception middleware ----------

public class AppException(string message, int statusCode = 400, IDictionary<string, string[]>? errors = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
    public IDictionary<string, string[]>? Errors { get; } = errors;
}

public class NotFoundException(string entity, object key) : AppException($"{entity} '{key}' was not found.", 404);

public class ForbiddenException(string message = "You do not have permission to perform this action.") : AppException(message, 403);

public class ConflictException(string message) : AppException(message, 409);

public class ValidationException(IDictionary<string, string[]> errors)
    : AppException("One or more validation errors occurred.", 400, errors)
{
    public ValidationException(string field, params string[] messages)
        : this(new Dictionary<string, string[]> { [field] = messages }) { }
}

public static partial class Slug
{
    public static string Generate(string text)
    {
        var normalized = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var c in normalized)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                sb.Append(c);
        var slug = sb.ToString().ToLowerInvariant();
        slug = NonAlnum().Replace(slug, "-").Trim('-');
        if (slug.Length > 180) slug = slug[..180].Trim('-');
        // Devanagari-only names produce empty slugs → use a random suffix
        return string.IsNullOrEmpty(slug) ? "item-" + Codes.Random(6).ToLowerInvariant() : slug;
    }

    /// <summary>Ensures uniqueness by appending -2, -3 … when the slug is taken.</summary>
    public static async Task<string> UniqueAsync(string text, Func<string, Task<bool>> exists)
    {
        var baseSlug = Generate(text);
        var slug = baseSlug;
        for (var i = 2; await exists(slug); i++) slug = $"{baseSlug}-{i}";
        return slug;
    }

    [GeneratedRegex("[^a-z0-9]+")] private static partial Regex NonAlnum();
}

public static class Codes
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars

    public static string Random(int length) =>
        string.Create(length, 0, (span, _) =>
        {
            for (var i = 0; i < span.Length; i++) span[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        });

    /// <summary>e.g. BK-20261125-7KX4Q</summary>
    public static string WithDate(string prefix) => $"{prefix}-{DateTime.UtcNow:yyyyMMdd}-{Random(5)}";
}
