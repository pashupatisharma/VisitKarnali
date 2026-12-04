using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.DTOs;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Services;

public interface IAuthService
{
    Task<AuthResponse> LoginAsync(LoginRequest req, CancellationToken ct = default);
    Task<AuthResponse> RegisterAsync(RegisterRequest req, CancellationToken ct = default);
    Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct = default);
    Task LogoutAsync(string? refreshToken, bool allSessions, CancellationToken ct = default);
    Task ChangePasswordAsync(ChangePasswordRequest req, CancellationToken ct = default);
    Task ForgotPasswordAsync(string email, CancellationToken ct = default);
    Task ResetPasswordAsync(ResetPasswordRequest req, CancellationToken ct = default);
    Task<UserInfo> GetProfileAsync(CancellationToken ct = default);
    Task<UserInfo> UpdateProfileAsync(UpdateProfileRequest req, CancellationToken ct = default);
}

public class AuthService(
    TourismDbContext db,
    ITokenService tokens,
    IPasswordHasher hasher,
    ICurrentUser currentUser,
    IEmailQueue email,
    IMemoryCache cache,
    IOptions<JwtSettings> jwtOptions,
    IOptions<SecuritySettings> securityOptions,
    IConfiguration config,
    ILogger<AuthService> logger) : IAuthService
{
    private readonly JwtSettings _jwt = jwtOptions.Value;
    private readonly SecuritySettings _sec = securityOptions.Value;
    private const string InvalidCredentials = "Invalid username or password.";
    private static readonly string DummyHash = BCrypt.Net.BCrypt.HashPassword("timing-equaliser", 12);

    public async Task<AuthResponse> LoginAsync(LoginRequest req, CancellationToken ct = default)
    {
        var login = req.Username.Trim();
        var user = await db.Users.Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Username == login || u.Email == login, ct);

        if (user == null)
        {
            // Equalise timing so usernames cannot be enumerated
            hasher.Verify(req.Password, DummyHash);
            await RecordLoginAsync(null, login, false, "Unknown user", ct);
            logger.LogWarning("Login failed: unknown user from {Ip}", currentUser.IpAddress);
            throw new AppException(InvalidCredentials, 401);
        }

        if (user.LockoutEndUtc > DateTime.UtcNow)
        {
            await RecordLoginAsync(user.Id, login, false, "Locked out", ct);
            logger.LogWarning("Login blocked: user {UserId} is locked out", user.Id);
            var minutes = Math.Ceiling((user.LockoutEndUtc.Value - DateTime.UtcNow).TotalMinutes);
            throw new AppException($"Account is temporarily locked due to repeated failed logins. Try again in {minutes} minute(s).", 423);
        }

        if (!hasher.Verify(req.Password, user.PasswordHash))
        {
            user.FailedLoginAttempts++;
            if (user.FailedLoginAttempts >= _sec.MaxFailedLoginAttempts)
            {
                user.LockoutEndUtc = DateTime.UtcNow.AddMinutes(_sec.LockoutMinutes);
                user.FailedLoginAttempts = 0;
                logger.LogWarning("User {Username} locked out after repeated failed logins from {Ip}", user.Username, currentUser.IpAddress);
            }
            await RecordLoginAsync(user.Id, login, false, "Wrong password", ct);
            logger.LogWarning("Login failed: wrong password for user {UserId} from {Ip}", user.Id, currentUser.IpAddress);
            throw new AppException(InvalidCredentials, 401);
        }

        if (!user.IsActive)
        {
            await RecordLoginAsync(user.Id, login, false, "Inactive account", ct);
            logger.LogWarning("Login blocked: inactive account {UserId}", user.Id);
            throw new AppException("Your account is deactivated. Please contact the municipality.", 403);
        }

        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        user.LastLoginAt = DateTime.UtcNow;
        await RecordLoginAsync(user.Id, login, true, null, saveNow: false, ct: ct);

        var response = await IssueTokensAsync(user, ct);
        logger.LogInformation("User {UserId} logged in from {Ip}", user.Id, currentUser.IpAddress);
        return response;
    }

    public async Task<AuthResponse> RegisterAsync(RegisterRequest req, CancellationToken ct = default)
    {
        var pwErrors = PasswordPolicy.Validate(req.Password);
        if (pwErrors.Count > 0) throw new ValidationException(nameof(req.Password), [.. pwErrors]);

        var username = req.Username.Trim();
        var emailAddr = req.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(u => u.Username == username, ct))
            throw new ValidationException(nameof(req.Username), "Username is already taken.");
        if (await db.Users.AnyAsync(u => u.Email == emailAddr, ct))
            throw new ValidationException(nameof(req.Email), "An account with this e-mail already exists.");

        var roleName = req.AccountType == AccountType.HomestayOwner ? Roles.HomestayOwner : Roles.Tourist;
        var role = await db.Roles.SingleAsync(r => r.Name == roleName, ct);

        var user = new User
        {
            FullName = req.FullName.Trim(),
            Username = username,
            Email = emailAddr,
            Phone = req.Phone?.Trim(),
            PasswordHash = hasher.Hash(req.Password),
            RoleId = role.Id,
            Role = role,
            PreferredLanguage = req.PreferredLanguage is "ne" ? "ne" : "en",
            LastLoginAt = DateTime.UtcNow
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("New user registered: {UserId} as {Role}", user.Id, role.Name);

        email.Enqueue(user.Email, "Welcome to Visit Karnali",
            EmailTemplates.Wrap("Welcome", $"<p>Dear {System.Net.WebUtility.HtmlEncode(user.FullName)},</p><p>Your {role.DisplayName} account has been created successfully.</p>"));
        return await IssueTokensAsync(user, ct);
    }

    public async Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct = default)
    {
        var hash = tokens.Hash(refreshToken);
        var stored = await db.RefreshTokens.Include(t => t.User).ThenInclude(u => u.Role)
            .FirstOrDefaultAsync(t => t.TokenHash == hash, ct)
            ?? throw new AppException("Invalid refresh token.", 401);

        if (stored.RevokedUtc != null)
        {
            // Token reuse → likely theft: revoke every session of this user
            logger.LogWarning("Refresh token reuse detected for user {UserId}", stored.UserId);
            await RevokeAllAsync(stored.User, ct);
            await db.SaveChangesAsync(ct);
            throw new AppException("Invalid refresh token.", 401);
        }
        if (!stored.IsActive || !stored.User.IsActive)
        {
            logger.LogInformation("Refresh rejected for user {UserId}: token expired or user inactive", stored.UserId);
            throw new AppException("Refresh token expired. Please log in again.", 401);
        }

        stored.RevokedUtc = DateTime.UtcNow;
        var response = await IssueTokensAsync(stored.User, ct, saveChanges: false);
        stored.ReplacedByTokenHash = tokens.Hash(response.RefreshToken);
        await db.SaveChangesAsync(ct);
        return response;
    }

    public async Task LogoutAsync(string? refreshToken, bool allSessions, CancellationToken ct = default)
    {
        if (allSessions && currentUser.UserId is int uid)
        {
            var user = await db.Users.FirstAsync(u => u.Id == uid, ct);
            await RevokeAllAsync(user, ct);
        }
        else if (!string.IsNullOrEmpty(refreshToken))
        {
            var hash = tokens.Hash(refreshToken);
            var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
            if (stored != null && (currentUser.UserId == null || stored.UserId == currentUser.UserId))
                stored.RevokedUtc ??= DateTime.UtcNow;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Logout (allSessions={AllSessions}) for user {UserId}", allSessions, currentUser.UserId);
    }

    public async Task ChangePasswordAsync(ChangePasswordRequest req, CancellationToken ct = default)
    {
        var user = await db.Users.FirstAsync(u => u.Id == RequireUserId(), ct);
        if (!hasher.Verify(req.CurrentPassword, user.PasswordHash))
        {
            logger.LogWarning("Password change failed for user {UserId}: wrong current password", user.Id);
            throw new ValidationException(nameof(req.CurrentPassword), "Current password is incorrect.");
        }
        if (req.CurrentPassword == req.NewPassword)
            throw new ValidationException(nameof(req.NewPassword), "New password must differ from the current password.");
        var errors = PasswordPolicy.Validate(req.NewPassword);
        if (errors.Count > 0) throw new ValidationException(nameof(req.NewPassword), [.. errors]);

        user.PasswordHash = hasher.Hash(req.NewPassword);
        user.MustChangePassword = false;
        user.PasswordChangedAt = DateTime.UtcNow;
        await RevokeAllAsync(user, ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Password changed for user {UserId}", user.Id);
    }

    public async Task ForgotPasswordAsync(string emailAddress, CancellationToken ct = default)
    {
        var normalized = emailAddress.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized && u.IsActive, ct);
        if (user == null)
        {
            logger.LogInformation("Password reset requested for unregistered or inactive email");
            return; // do not reveal whether the e-mail exists
        }

        var token = tokens.CreateRandomToken(32);
        user.PasswordResetTokenHash = tokens.Hash(token);
        user.PasswordResetExpiresUtc = DateTime.UtcNow.AddMinutes(_sec.PasswordResetTokenMinutes);
        await db.SaveChangesAsync(ct);

        var baseUrl = config["App:FrontendBaseUrl"]?.TrimEnd('/') ?? "http://localhost:4200";
        var link = $"{baseUrl}/reset-password?email={Uri.EscapeDataString(user.Email)}&token={Uri.EscapeDataString(token)}";
        email.Enqueue(user.Email, "Password reset request", EmailTemplates.PasswordReset(user.FullName, link));
        logger.LogInformation("Password reset email queued for user {UserId}", user.Id);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest req, CancellationToken ct = default)
    {
        var normalized = req.Email.Trim().ToLowerInvariant();
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized, ct);
        if (user?.PasswordResetTokenHash == null || user.PasswordResetExpiresUtc < DateTime.UtcNow ||
            !string.Equals(user.PasswordResetTokenHash, tokens.Hash(req.Token), StringComparison.Ordinal))
        {
            logger.LogWarning("Password reset failed: invalid or expired token");
            throw new AppException("The password reset link is invalid or has expired.");
        }

        var errors = PasswordPolicy.Validate(req.NewPassword);
        if (errors.Count > 0) throw new ValidationException(nameof(req.NewPassword), [.. errors]);

        user.PasswordHash = hasher.Hash(req.NewPassword);
        user.PasswordResetTokenHash = null;
        user.PasswordResetExpiresUtc = null;
        user.FailedLoginAttempts = 0;
        user.LockoutEndUtc = null;
        user.MustChangePassword = false;
        user.PasswordChangedAt = DateTime.UtcNow;
        await RevokeAllAsync(user, ct);
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Password reset completed for user {UserId}", user.Id);
    }

    public async Task<UserInfo> GetProfileAsync(CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstAsync(u => u.Id == RequireUserId(), ct);
        return ToUserInfo(user, await GetPermissionsAsync(user.Role, ct));
    }

    public async Task<UserInfo> UpdateProfileAsync(UpdateProfileRequest req, CancellationToken ct = default)
    {
        var user = await db.Users.Include(u => u.Role).FirstAsync(u => u.Id == RequireUserId(), ct);
        user.FullName = req.FullName.Trim();
        user.Phone = req.Phone?.Trim();
        if (req.PreferredLanguage is "en" or "ne") user.PreferredLanguage = req.PreferredLanguage;
        await db.SaveChangesAsync(ct);
        return ToUserInfo(user, await GetPermissionsAsync(user.Role, ct));
    }

    // ------------------------------------------------------------------

    private async Task<AuthResponse> IssueTokensAsync(User user, CancellationToken ct, bool saveChanges = true)
    {
        var permissions = await GetPermissionsAsync(user.Role, ct);
        var (access, accessExp) = tokens.CreateAccessToken(user, user.Role.Name, permissions);

        var refresh = tokens.CreateRandomToken();
        var refreshExp = DateTime.UtcNow.AddDays(_jwt.RefreshTokenDays);
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id,
            TokenHash = tokens.Hash(refresh),
            ExpiresUtc = refreshExp,
            CreatedByIp = currentUser.IpAddress
        });

        // Housekeeping: drop this user's long-dead refresh tokens
        var cutoff = DateTime.UtcNow.AddDays(-30);
        await db.RefreshTokens.Where(t => t.UserId == user.Id && t.ExpiresUtc < cutoff).ExecuteDeleteAsync(ct);

        if (saveChanges) await db.SaveChangesAsync(ct);
        return new AuthResponse(access, accessExp, refresh, refreshExp, ToUserInfo(user, permissions));
    }

    private async Task<List<string>> GetPermissionsAsync(Role role, CancellationToken ct)
    {
        if (role.Name == Roles.SuperAdmin)
            return await db.Permissions.Select(p => p.Code).ToListAsync(ct);
        return await db.RolePermissions.Where(rp => rp.RoleId == role.Id).Select(rp => rp.Permission.Code).ToListAsync(ct);
    }

    private async Task RevokeAllAsync(User user, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        await db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedUtc == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedUtc, now), ct);
        user.SecurityStamp++;
        cache.Remove($"user-state:{user.Id}");
    }

    private async Task RecordLoginAsync(int? userId, string username, bool success, string? reason, CancellationToken ct, bool saveNow = true)
    {
        db.LoginHistories.Add(new LoginHistory
        {
            UserId = userId,
            Username = username.Length > 256 ? username[..256] : username,
            Success = success,
            FailureReason = reason,
            IpAddress = currentUser.IpAddress,
            UserAgent = currentUser.UserAgent
        });
        if (saveNow) await db.SaveChangesAsync(ct);
    }

    private int RequireUserId() => currentUser.UserId ?? throw new AppException("Not authenticated.", 401);

    internal static UserInfo ToUserInfo(User u, IReadOnlyList<string> permissions) => new(
        u.Id, u.FullName, u.Username, u.Email, u.Phone, u.Role.Name, u.Role.DisplayName,
        permissions, u.PreferredLanguage, u.MustChangePassword);
}