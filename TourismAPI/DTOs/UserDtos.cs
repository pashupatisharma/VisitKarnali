using System.ComponentModel.DataAnnotations;
using TourismAPI.Common;

namespace TourismAPI.DTOs;

public class UserQuery : PageQuery
{
    public string? Role { get; set; }
    public bool? IsActive { get; set; }
}

public record UserListItem(
    int Id, string FullName, string Username, string Email, string? Phone,
    string Role, string RoleDisplayName, bool IsActive, bool IsLockedOut,
    DateTime? LastLoginAt, DateTime CreatedAt);

public record CreateUserRequest(
    [Required, MaxLength(150)] string FullName,
    [Required, MaxLength(64), RegularExpression("^[a-zA-Z0-9._-]{3,64}$")] string Username,
    [Required, EmailAddress, MaxLength(256)] string Email,
    [Phone, MaxLength(20)] string? Phone,
    [Required] string Role,
    [Required, MaxLength(128)] string Password,
    bool MustChangePassword = true);

public record UpdateUserRequest(
    [Required, MaxLength(150)] string FullName,
    [Required, EmailAddress, MaxLength(256)] string Email,
    [Phone, MaxLength(20)] string? Phone,
    [Required] string Role,
    bool IsActive);

public record AdminResetPasswordRequest([Required, MaxLength(128)] string NewPassword, bool MustChangePassword = true);

public record SetActiveRequest(bool IsActive);

public record RoleDto(int Id, string Name, string DisplayName, string? Description, bool IsSystem, int UserCount, IReadOnlyList<string> Permissions);

public record PermissionDto(int Id, string Code, string Name, string Module);

public record UpdateRolePermissionsRequest([Required] List<string> Permissions);

public record LoginHistoryDto(long Id, int? UserId, string Username, bool Success, string? FailureReason, string? IpAddress, string? UserAgent, DateTime TimestampUtc);

public record AuditLogDto(long Id, int? UserId, string? Username, string Action, string EntityName, string? EntityId, string? Changes, string? IpAddress, DateTime TimestampUtc);

public class AuditQuery : PageQuery
{
    public string? EntityName { get; set; }
    public string? EntityId { get; set; }
    public int? UserId { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public class LoginHistoryQuery : PageQuery
{
    public int? UserId { get; set; }
    public bool? Success { get; set; }
    public DateTime? From { get; set; }
    public DateTime? To { get; set; }
}

public record NotificationDto(long Id, string Title, string Message, string Type, string? Link, bool IsRead, DateTime CreatedUtc);
