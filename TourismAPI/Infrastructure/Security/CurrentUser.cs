using System.Security.Claims;
using TourismAPI.Domain;

namespace TourismAPI.Infrastructure.Security;

public interface ICurrentUser
{
    int? UserId { get; }
    string? Username { get; }
    string? Role { get; }
    string? IpAddress { get; }
    string? UserAgent { get; }
    bool IsAuthenticated { get; }
    bool IsInRole(string role);
    bool IsInAnyRole(params string[] roles);
    bool HasPermission(string permission);
    /// <summary>Municipality staff (anyone other than Homestay Owner / Tourist).</summary>
    bool IsStaff { get; }
}

public class CurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public int? UserId => int.TryParse(Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
    public string? Username => Principal?.FindFirstValue(ClaimTypes.Name);
    public string? Role => Principal?.FindFirstValue(ClaimTypes.Role);
    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public string? IpAddress
    {
        get
        {
            var ctx = accessor.HttpContext;
            return ctx?.Connection.RemoteIpAddress?.ToString();
        }
    }

    public string? UserAgent
    {
        get
        {
            var ua = accessor.HttpContext?.Request.Headers.UserAgent.ToString();
            return string.IsNullOrEmpty(ua) ? null : ua.Length > 512 ? ua[..512] : ua;
        }
    }

    public bool IsInRole(string role) => Principal?.IsInRole(role) == true;
    public bool IsInAnyRole(params string[] roles) => roles.Any(IsInRole);

    public bool HasPermission(string permission) =>
        IsInRole(Roles.SuperAdmin) ||
        Principal?.HasClaim(AppClaimTypes.Permission, permission) == true;

    public bool IsStaff => IsAuthenticated && !IsInAnyRole(Roles.HomestayOwner, Roles.Tourist);
}

public static class AppClaimTypes
{
    public const string Permission = "permission";
    public const string SecurityStamp = "sstamp";
    public const string FullName = "full_name";
}
