using Ganss.Xss;

namespace TourismAPI.Infrastructure.Security;

/// <summary>Sanitizes rich-text (CMS / description) HTML to prevent stored XSS (Chapter 14.5).</summary>
public interface IHtmlSanitizerService
{
    string? Sanitize(string? html);
}

public class HtmlSanitizerService : IHtmlSanitizerService
{
    private readonly HtmlSanitizer _sanitizer;

    public HtmlSanitizerService()
    {
        _sanitizer = new HtmlSanitizer();
        _sanitizer.AllowedSchemes.Clear();
        _sanitizer.AllowedSchemes.Add("https");
        _sanitizer.AllowedSchemes.Add("http");
        _sanitizer.AllowedSchemes.Add("mailto");
        _sanitizer.AllowedTags.Add("iframe"); // embedded video
        _sanitizer.AllowedAttributes.Add("allowfullscreen");
        _sanitizer.AllowedAttributes.Add("class");
        _sanitizer.PostProcessNode += (_, e) =>
        {
            // Only allow iframes from trusted video hosts
            if (e.Node is AngleSharp.Dom.IElement { TagName: "IFRAME" } el)
            {
                var src = el.GetAttribute("src") ?? "";
                if (!src.StartsWith("https://www.youtube.com/embed/", StringComparison.OrdinalIgnoreCase) &&
                    !src.StartsWith("https://www.youtube-nocookie.com/embed/", StringComparison.OrdinalIgnoreCase) &&
                    !src.StartsWith("https://player.vimeo.com/video/", StringComparison.OrdinalIgnoreCase))
                {
                    el.Remove();
                }
            }
        };
    }

    public string? Sanitize(string? html) => string.IsNullOrWhiteSpace(html) ? html : _sanitizer.Sanitize(html);
}
