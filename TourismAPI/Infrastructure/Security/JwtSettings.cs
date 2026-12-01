namespace TourismAPI.Infrastructure.Security;

public class JwtSettings
{
    public const string Section = "Jwt";
    public string Issuer { get; set; } = "TourismAPI";
    public string Audience { get; set; } = "TourismPortal";
    /// <summary>HMAC signing key – at least 32 characters. Keep it out of source control in production.</summary>
    public string SecretKey { get; set; } = string.Empty;
    /// <summary>Access-token lifetime = session timeout.</summary>
    public int AccessTokenMinutes { get; set; } = 30;
    public int RefreshTokenDays { get; set; } = 7;
}

public class SecuritySettings
{
    public const string Section = "Security";
    public int MaxFailedLoginAttempts { get; set; } = 5;
    public int LockoutMinutes { get; set; } = 15;
    public int PasswordResetTokenMinutes { get; set; } = 30;
    public string[] AllowedOrigins { get; set; } = ["http://localhost:4200"];
}
