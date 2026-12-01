using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using TourismAPI.DTOs;
using TourismAPI.Services;

namespace TourismAPI.Controllers;

/// <summary>Authentication: login, registration, token refresh, password management.</summary>
[Route("api/auth")]
public class AuthController(IAuthService auth) : ApiControllerBase
{
    /// <summary>Login (also available as POST /api/login).</summary>
    [HttpPost("login")]
    [HttpPost("/api/login")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest req, CancellationToken ct) => Ok(await auth.LoginAsync(req, ct));

    /// <summary>Self-registration for tourists and homestay owners.</summary>
    [HttpPost("register")]
    [AllowAnonymous, EnableRateLimiting(PublicWritePolicy)]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest req, CancellationToken ct) => Ok(await auth.RegisterAsync(req, ct));

    [HttpPost("refresh")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<ActionResult<AuthResponse>> Refresh(RefreshRequest req, CancellationToken ct) => Ok(await auth.RefreshAsync(req.RefreshToken, ct));

    /// <summary>Revokes the given refresh token, or every session when allSessions=true.</summary>
    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout([FromBody] RefreshRequest? req, [FromQuery] bool allSessions, CancellationToken ct)
    {
        await auth.LogoutAsync(req?.RefreshToken, allSessions && User.Identity?.IsAuthenticated == true, ct);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserInfo>> Me(CancellationToken ct) => Ok(await auth.GetProfileAsync(ct));

    [HttpPut("me")]
    [Authorize]
    public async Task<ActionResult<UserInfo>> UpdateMe(UpdateProfileRequest req, CancellationToken ct) => Ok(await auth.UpdateProfileAsync(req, ct));

    [HttpPost("change-password")]
    [Authorize]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest req, CancellationToken ct)
    {
        await auth.ChangePasswordAsync(req, ct);
        return NoContent();
    }

    /// <summary>Always returns 202 so that registered e-mail addresses cannot be discovered.</summary>
    [HttpPost("forgot-password")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest req, CancellationToken ct)
    {
        await auth.ForgotPasswordAsync(req.Email, ct);
        return Accepted(new { message = "If the e-mail is registered, a reset link has been sent." });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous, EnableRateLimiting(LoginPolicy)]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest req, CancellationToken ct)
    {
        await auth.ResetPasswordAsync(req, ct);
        return NoContent();
    }
}
