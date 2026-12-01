using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using TourismAPI.Common;
using TourismAPI.Data;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Infrastructure.Middleware;

/// <summary>Converts exceptions into RFC 7807 ProblemDetails responses without leaking internals.</summary>
public class ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger, IHostEnvironment env)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        try
        {
            await next(ctx);
        }
        catch (AppException ex)
        {
            await WriteAsync(ctx, ex.StatusCode, ex.Message, ex.Errors);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            logger.LogWarning(ex, "Concurrency conflict");
            await WriteAsync(ctx, 409, "The record was modified by another user. Please reload and try again.");
        }
        catch (DbUpdateException ex) when (ex.InnerException?.Message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase) == true)
        {
            logger.LogWarning(ex, "Unique constraint violation");
            await WriteAsync(ctx, 409, "A record with the same unique value already exists.");
        }
        catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested)
        {
            ctx.Response.StatusCode = 499;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled exception for {Method} {Path}", ctx.Request.Method, ctx.Request.Path);
            await WriteAsync(ctx, 500, env.IsDevelopment() ? ex.Message : "An unexpected error occurred.");
        }
    }

    private static async Task WriteAsync(HttpContext ctx, int status, string detail, IDictionary<string, string[]>? errors = null)
    {
        if (ctx.Response.HasStarted) return;
        ctx.Response.Clear();
        ctx.Response.StatusCode = status;
        ctx.Response.ContentType = "application/problem+json";
        var problem = errors is { Count: > 0 }
            ? new ValidationProblemDetails(errors) { Status = status, Detail = detail }
            : new ProblemDetails { Status = status, Detail = detail };
        problem.Title = status switch
        {
            400 => "Bad Request",
            401 => "Unauthorized",
            403 => "Forbidden",
            404 => "Not Found",
            409 => "Conflict",
            _ => "Server Error"
        };
        problem.Extensions["traceId"] = ctx.TraceIdentifier;
        await ctx.Response.WriteAsJsonAsync(problem, problem.GetType(), (System.Text.Json.JsonSerializerOptions?)null, "application/problem+json");
    }
}

/// <summary>Defence-in-depth HTTP security headers.</summary>
public class SecurityHeadersMiddleware(RequestDelegate next)
{
    public Task InvokeAsync(HttpContext ctx)
    {
        var h = ctx.Response.Headers;
        h["X-Content-Type-Options"] = "nosniff";
        h["X-Frame-Options"] = "DENY";
        h["Referrer-Policy"] = "strict-origin-when-cross-origin";
        h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
        h["Cross-Origin-Opener-Policy"] = "same-origin";
        if (!ctx.Request.Path.StartsWithSegments("/scalar") && !ctx.Request.Path.StartsWithSegments("/openapi")
            && !ctx.Request.Path.StartsWithSegments("/swagger"))
            h["Content-Security-Policy"] = "default-src 'none'; img-src 'self' data:; media-src 'self'; frame-ancestors 'none'";
        return next(ctx);
    }
}

/// <summary>
/// Rejects access tokens issued before the user's last password change / forced logout,
/// and tokens of deactivated users. Cached per user for 30 seconds.
/// </summary>
public class TokenValidationMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext ctx, TourismDbContext db, IMemoryCache cache)
    {
        if (ctx.User.Identity?.IsAuthenticated == true &&
            int.TryParse(ctx.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            var state = await cache.GetOrCreateAsync($"user-state:{userId}", async e =>
            {
                e.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(30);
                return await db.Users.AsNoTracking().Where(u => u.Id == userId)
                    .Select(u => new { u.IsActive, u.SecurityStamp }).FirstOrDefaultAsync();
            });
            var stamp = ctx.User.FindFirstValue(AppClaimTypes.SecurityStamp);
            if (state == null || !state.IsActive || stamp != state.SecurityStamp.ToString())
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await ctx.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = 401, Title = "Unauthorized", Detail = "Session is no longer valid. Please log in again."
                });
                return;
            }
        }
        await next(ctx);
    }
}
