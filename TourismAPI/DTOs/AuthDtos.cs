using System.ComponentModel.DataAnnotations;

namespace TourismAPI.DTOs;

public record LoginRequest(
    [Required, MaxLength(256)] string Username,
    [Required, MaxLength(128)] string Password);

public enum AccountType { Tourist = 0, HomestayOwner = 1 }

public record RegisterRequest(
    [Required, MaxLength(150)] string FullName,
    [Required, MaxLength(64), RegularExpression("^[a-zA-Z0-9._-]{3,64}$", ErrorMessage = "Username may contain letters, digits, '.', '_' or '-' (3–64 chars).")] string Username,
    [Required, EmailAddress, MaxLength(256)] string Email,
    [Phone, MaxLength(20)] string? Phone,
    [Required, MaxLength(128)] string Password,
    AccountType AccountType = AccountType.Tourist,
    [MaxLength(5)] string? PreferredLanguage = "en");

public record RefreshRequest([Required] string RefreshToken);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, MaxLength(128)] string NewPassword);

public record ForgotPasswordRequest([Required, EmailAddress] string Email);

public record ResetPasswordRequest(
    [Required, EmailAddress] string Email,
    [Required] string Token,
    [Required, MaxLength(128)] string NewPassword);

public record UpdateProfileRequest(
    [Required, MaxLength(150)] string FullName,
    [Phone, MaxLength(20)] string? Phone,
    [MaxLength(5)] string? PreferredLanguage);

public record UserInfo(
    int Id, string FullName, string Username, string Email, string? Phone,
    string Role, string RoleDisplayName, IReadOnlyList<string> Permissions,
    string PreferredLanguage, bool MustChangePassword);

public record AuthResponse(
    string AccessToken, DateTime AccessTokenExpiresUtc,
    string RefreshToken, DateTime RefreshTokenExpiresUtc,
    UserInfo User);
