using Microsoft.EntityFrameworkCore;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.DTOs;

namespace TourismAPI.Services;

public interface IGisService
{
    Task<IReadOnlyList<MapMarker>> GetMarkersAsync(string? types, CancellationToken ct = default);
    Task<IReadOnlyList<NearbyItem>> GetNearbyAsync(NearbyQuery q, CancellationToken ct = default);
    Task<IReadOnlyList<SearchResultItem>> SearchAsync(string term, int limit, CancellationToken ct = default);
}

/// <summary>
/// GIS &amp; Location Services: returns GeoJSON-friendly markers for Google Maps / OpenStreetMap (Leaflet)
/// plus proximity search. Route guidance is delegated to the map provider on the client using these coordinates.
/// </summary>
public class GisService(TourismDbContext db) : IGisService
{
    public async Task<IReadOnlyList<MapMarker>> GetMarkersAsync(string? types, CancellationToken ct = default)
    {
        var wanted = string.IsNullOrWhiteSpace(types)
            ? new HashSet<string> { "destination", "homestay", "event" }
            : types.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(t => t.ToLowerInvariant()).ToHashSet();
        var markers = new List<MapMarker>();

        if (wanted.Contains("destination"))
            markers.AddRange(await db.Destinations.AsNoTracking()
                .Where(d => d.Status == ContentStatus.Published && d.Latitude != null && d.Longitude != null)
                .Select(d => new MapMarker("destination", d.Id, d.NameEnglish, d.NameNepali, d.Slug, d.Category.ToString(),
                    d.Latitude!.Value, d.Longitude!.Value, d.CoverImage, d.ShortDescription))
                .ToListAsync(ct));

        if (wanted.Contains("homestay"))
            markers.AddRange(await db.Homestays.AsNoTracking()
                .Where(h => h.Status == HomestayStatus.Approved && h.Latitude != null && h.Longitude != null)
                .Select(h => new MapMarker("homestay", h.Id, h.PropertyName, h.PropertyNameNepali, h.Slug, "Homestay",
                    h.Latitude!.Value, h.Longitude!.Value, h.CoverImage,
                    h.Rooms.Where(r => r.Status == RoomStatus.Available).Min(r => (decimal?)r.Price).ToString()))
                .ToListAsync(ct));

        if (wanted.Contains("event"))
        {
            var today = DateTime.UtcNow.Date;
            markers.AddRange(await db.Events.AsNoTracking()
                .Where(e => e.Status == ContentStatus.Published && (e.EndDate ?? e.StartDate) >= today &&
                            ((e.Latitude != null && e.Longitude != null) || (e.Destination != null && e.Destination.Latitude != null)))
                .Select(e => new MapMarker("event", e.Id, e.EventName, e.EventNameNepali, e.Slug, e.EventType.ToString(),
                    e.Latitude ?? e.Destination!.Latitude!.Value, e.Longitude ?? e.Destination!.Longitude!.Value, e.Image,
                    e.StartDate.ToString()))
                .ToListAsync(ct));
        }
        return markers;
    }

    public async Task<IReadOnlyList<NearbyItem>> GetNearbyAsync(NearbyQuery q, CancellationToken ct = default)
    {
        var markers = await GetMarkersAsync(q.Type, ct);
        var box = Geo.BoundingBox(q.Lat, q.Lng, q.RadiusKm);
        return markers
            .Where(m => m.Latitude >= box.MinLat && m.Latitude <= box.MaxLat && m.Longitude >= box.MinLng && m.Longitude <= box.MaxLng)
            .Select(m => new NearbyItem(m.Id, m.Name, m.Slug, m.Type, m.Image, m.Latitude, m.Longitude, Geo.DistanceKm(q.Lat, q.Lng, m.Latitude, m.Longitude)))
            .Where(n => n.DistanceKm <= q.RadiusKm)
            .OrderBy(n => n.DistanceKm)
            .Take(100)
            .ToList();
    }

    /// <summary>Site-wide search across destinations, homestays, events, packages and posts.</summary>
    public async Task<IReadOnlyList<SearchResultItem>> SearchAsync(string term, int limit, CancellationToken ct = default)
    {
        term = term.Trim();
        if (term.Length < 2) throw new ValidationException("q", "Search term must contain at least 2 characters.");
        limit = Math.Clamp(limit, 1, 20);
        var now = DateTime.UtcNow;
        var results = new List<SearchResultItem>();

        results.AddRange(await db.Destinations.AsNoTracking()
            .Where(d => d.Status == ContentStatus.Published && (d.NameEnglish.Contains(term) || (d.NameNepali != null && d.NameNepali.Contains(term)) ||
                                                                (d.ShortDescription != null && d.ShortDescription.Contains(term)) || (d.Address != null && d.Address.Contains(term))))
            .OrderByDescending(d => d.ViewCount).Take(limit)
            .Select(d => new SearchResultItem("destination", d.Id, d.NameEnglish, d.NameNepali, d.Slug, d.ShortDescription, d.CoverImage))
            .ToListAsync(ct));
        results.AddRange(await db.Homestays.AsNoTracking()
            .Where(h => h.Status == HomestayStatus.Approved && (h.PropertyName.Contains(term) || (h.PropertyNameNepali != null && h.PropertyNameNepali.Contains(term)) || h.Address.Contains(term)))
            .OrderByDescending(h => h.AverageRating).Take(limit)
            .Select(h => new SearchResultItem("homestay", h.Id, h.PropertyName, h.PropertyNameNepali, h.Slug, h.Address, h.CoverImage))
            .ToListAsync(ct));
        results.AddRange(await db.Events.AsNoTracking()
            .Where(e => e.Status == ContentStatus.Published && (e.EventName.Contains(term) || (e.EventNameNepali != null && e.EventNameNepali.Contains(term)) || (e.Venue != null && e.Venue.Contains(term))))
            .OrderByDescending(e => e.StartDate).Take(limit)
            .Select(e => new SearchResultItem("event", e.Id, e.EventName, e.EventNameNepali, e.Slug, e.Venue, e.Image))
            .ToListAsync(ct));
        results.AddRange(await db.Packages.AsNoTracking()
            .Where(p => p.Status == ContentStatus.Published && (p.TitleEnglish.Contains(term) || (p.TitleNepali != null && p.TitleNepali.Contains(term))))
            .Take(limit)
            .Select(p => new SearchResultItem("package", p.Id, p.TitleEnglish, p.TitleNepali, p.Slug, null, p.CoverImage))
            .ToListAsync(ct));
        results.AddRange(await db.ContentPosts.AsNoTracking()
            .Where(p => p.Status == ContentStatus.Published && (p.PublishedAt == null || p.PublishedAt <= now) &&
                        (p.Title.Contains(term) || (p.TitleNepali != null && p.TitleNepali.Contains(term)) || (p.Summary != null && p.Summary.Contains(term))))
            .OrderByDescending(p => p.PublishedAt).Take(limit)
            .Select(p => new SearchResultItem(p.PostType.ToString().ToLower(), p.Id, p.Title, p.TitleNepali, p.Slug, p.Summary, p.Image))
            .ToListAsync(ct));
        return results;
    }
}
