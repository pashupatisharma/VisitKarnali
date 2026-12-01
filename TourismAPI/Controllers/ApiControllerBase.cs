using System.Collections;
using System.Globalization;
using System.Text;
using Microsoft.AspNetCore.Mvc;

namespace TourismAPI.Controllers;

[ApiController]
[Produces("application/json")]
public abstract class ApiControllerBase : ControllerBase
{
    public const string PublicWritePolicy = "public-write";
    public const string LoginPolicy = "login";

    /// <summary>Returns JSON, or a CSV download when <paramref name="format"/> is "csv".</summary>
    protected IActionResult JsonOrCsv<T>(object payload, IEnumerable<T>? rows, string? format, string fileName)
    {
        if (!string.Equals(format, "csv", StringComparison.OrdinalIgnoreCase) || rows == null) return Ok(payload);
        return File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(ToCsv(rows))).ToArray(),
            "text/csv", $"{fileName}_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    private static string ToCsv<T>(IEnumerable<T> rows)
    {
        var props = typeof(T).GetProperties().Where(p => p.PropertyType == typeof(string) || !typeof(IEnumerable).IsAssignableFrom(p.PropertyType)).ToArray();
        var sb = new StringBuilder();
        sb.AppendLine(string.Join(',', props.Select(p => Escape(p.Name))));
        foreach (var row in rows)
            sb.AppendLine(string.Join(',', props.Select(p => Escape(Convert.ToString(p.GetValue(row), CultureInfo.InvariantCulture)))));
        return sb.ToString();
    }

    private static string Escape(string? v)
    {
        if (string.IsNullOrEmpty(v)) return "";
        // Neutralise spreadsheet formula injection
        if (v[0] is '=' or '+' or '-' or '@' && !decimal.TryParse(v, NumberStyles.Any, CultureInfo.InvariantCulture, out _)) v = "'" + v;
        return v.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? $"\"{v.Replace("\"", "\"\"")}\"" : v;
    }
}
