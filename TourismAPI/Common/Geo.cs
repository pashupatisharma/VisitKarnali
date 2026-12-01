namespace TourismAPI.Common;

public static class Geo
{
    private const double EarthRadiusKm = 6371.0;

    /// <summary>Great-circle distance between two coordinates (Haversine).</summary>
    public static double DistanceKm(decimal lat1, decimal lng1, decimal lat2, decimal lng2)
    {
        double ToRad(decimal d) => (double)d * Math.PI / 180.0;
        var dLat = ToRad(lat2 - lat1);
        var dLng = ToRad(lng2 - lng1);
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(ToRad(lat1)) * Math.Cos(ToRad(lat2)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
        return Math.Round(EarthRadiusKm * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a)), 2);
    }

    /// <summary>Rough bounding box (degrees) used to pre-filter in SQL before computing exact distances.</summary>
    public static (decimal MinLat, decimal MaxLat, decimal MinLng, decimal MaxLng) BoundingBox(decimal lat, decimal lng, double radiusKm)
    {
        var dLat = (decimal)(radiusKm / 111.0);
        var cos = Math.Max(0.01, Math.Cos((double)lat * Math.PI / 180.0));
        var dLng = (decimal)(radiusKm / (111.0 * cos));
        return (lat - dLat, lat + dLat, lng - dLng, lng + dLng);
    }
}
