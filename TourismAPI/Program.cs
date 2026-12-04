using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;
using Serilog;
using TourismAPI.Controllers;
using TourismAPI.Data;
using TourismAPI.Infrastructure;
using TourismAPI.Infrastructure.Files;
using TourismAPI.Infrastructure.Integrations;
using TourismAPI.Infrastructure.Middleware;
using TourismAPI.Infrastructure.Notifications;
using TourismAPI.Infrastructure.Security;
using TourismAPI.Services;

Log.Logger = new LoggerConfiguration().WriteTo.Console().CreateBootstrapLogger();

try
{
    var builder = WebApplication.CreateBuilder(args);

    // ---------------- Logging (Serilog: Console + File) ----------------
    builder.Host.UseSerilog((context, services, configuration) =>
    {
        configuration
            .ReadFrom.Configuration(context.Configuration)
            .ReadFrom.Services(services)
            .Enrich.FromLogContext()
            .WriteTo.Console()
            .WriteTo.File(
                path: "Logs/log-.txt",
                rollingInterval: RollingInterval.Day,
                retainedFileCountLimit: 30,
                shared: true,
                outputTemplate:
                    "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] {Message:lj}{NewLine}{Exception}");
    });

    // ---------------- Options ----------------
    builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection(JwtSettings.Section));
    builder.Services.Configure<SecuritySettings>(builder.Configuration.GetSection(SecuritySettings.Section));
    builder.Services.Configure<FileStorageSettings>(builder.Configuration.GetSection(FileStorageSettings.Section));
    builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection(EmailSettings.Section));
    builder.Services.Configure<BackupSettings>(builder.Configuration.GetSection(BackupSettings.Section));

    var jwt = builder.Configuration.GetSection(JwtSettings.Section).Get<JwtSettings>() ?? new JwtSettings();
    if (string.IsNullOrWhiteSpace(jwt.SecretKey) || Encoding.UTF8.GetByteCount(jwt.SecretKey) < 32)
        throw new InvalidOperationException("Jwt:SecretKey must be configured with at least 32 characters (use user-secrets or an environment variable).");
    var security = builder.Configuration.GetSection(SecuritySettings.Section).Get<SecuritySettings>() ?? new SecuritySettings();

    // ---------------- Data ----------------
    builder.Services.AddDbContext<TourismDbContext>(o => o
        .UseSqlServer(builder.Configuration.GetConnectionString("TourismDb"), sql => sql.CommandTimeout(60)
            // 120 = SQL Server 2014 (avoids OPENJSON). Raise to 130+ when hosted on SQL Server 2016 or newer.
            .UseCompatibilityLevel(builder.Configuration.GetValue("Database:CompatibilityLevel", 120)))
        .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.CoreEventId.PossibleIncorrectRequiredNavigationWithQueryFilterInteractionWarning)));
    builder.Services.AddScoped(typeof(IRepository<>), typeof(Repository<>));
    builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();

    // ---------------- Infrastructure ----------------
    builder.Services.AddHttpContextAccessor();
    builder.Services.AddMemoryCache();
    builder.Services.AddScoped<ICurrentUser, CurrentUser>();
    builder.Services.AddSingleton<ITokenService, TokenService>();
    builder.Services.AddSingleton<IPasswordHasher, BCryptPasswordHasher>();
    builder.Services.AddSingleton<IHtmlSanitizerService, HtmlSanitizerService>();
    builder.Services.AddSingleton<IFileStorageService, FileStorageService>();
    builder.Services.AddSingleton<EmailQueue>();
    builder.Services.AddSingleton<IEmailQueue>(sp => sp.GetRequiredService<EmailQueue>());
    builder.Services.AddHostedService<EmailBackgroundService>();
    builder.Services.AddScoped<IEmailService, EmailService>();
    builder.Services.AddScoped<INotificationService, NotificationService>();
    builder.Services.AddSingleton<ISmsGateway, LoggingSmsGateway>();

    // ---------------- Application services ----------------
    builder.Services.AddScoped<IAuthService, AuthService>();
    builder.Services.AddScoped<IUserService, UserService>();
    builder.Services.AddScoped<IDestinationService, DestinationService>();
    builder.Services.AddScoped<ITourismInfoService, TourismInfoService>();
    builder.Services.AddScoped<IHomestayService, HomestayService>();
    builder.Services.AddScoped<IBookingService, BookingService>();
    builder.Services.AddScoped<IReviewService, ReviewService>();
    builder.Services.AddScoped<IInquiryService, InquiryService>();
    builder.Services.AddScoped<IComplaintService, ComplaintService>();
    builder.Services.AddScoped<IEventService, EventService>();
    builder.Services.AddScoped<IGalleryService, GalleryService>();
    builder.Services.AddScoped<ICmsService, CmsService>();
    builder.Services.AddScoped<IReportService, ReportService>();
    builder.Services.AddScoped<IGisService, GisService>();
    builder.Services.AddScoped<INotificationQueryService, NotificationQueryService>();
    builder.Services.AddScoped<IBackupService, BackupService>();
    builder.Services.AddHostedService<BackupHostedService>();

    // ---------------- Authentication & authorization (JWT + RBAC) ----------------
    builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
        .AddJwtBearer(o =>
        {
            o.MapInboundClaims = false;
            o.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = jwt.Issuer,
                ValidateAudience = true,
                ValidAudience = jwt.Audience,
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.SecretKey)),
                ValidateLifetime = true,
                ClockSkew = TimeSpan.FromSeconds(30),
                NameClaimType = System.Security.Claims.ClaimTypes.Name,
                RoleClaimType = System.Security.Claims.ClaimTypes.Role
            };
        });
    builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();
    builder.Services.AddSingleton<IAuthorizationHandler, PermissionHandler>();
    builder.Services.AddAuthorization();

    // ---------------- Rate limiting (brute force / abuse protection) ----------------
    builder.Services.AddRateLimiter(o =>
    {
        o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        static string Ip(HttpContext ctx) => ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        o.AddPolicy(ApiControllerBase.LoginPolicy, ctx => RateLimitPartition.GetFixedWindowLimiter(Ip(ctx),
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        o.AddPolicy(ApiControllerBase.PublicWritePolicy, ctx => RateLimitPartition.GetFixedWindowLimiter(Ip(ctx),
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx => RateLimitPartition.GetSlidingWindowLimiter(Ip(ctx),
            _ => new SlidingWindowRateLimiterOptions { PermitLimit = 600, Window = TimeSpan.FromMinutes(1), SegmentsPerWindow = 6, QueueLimit = 0 }));
    });

    // ---------------- Web ----------------
    builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
        .WithOrigins(security.AllowedOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .WithExposedHeaders("Content-Disposition")));

    builder.Services.AddControllers()
        .AddJsonOptions(o =>
        {
            o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
            o.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.Never;
        });
    builder.Services.Configure<ApiBehaviorOptions>(o => o.SuppressMapClientErrors = false);
    builder.Services.AddProblemDetails();
    builder.Services.AddOutputCache();
    builder.Services.AddResponseCompression(o =>
    {
        o.EnableForHttps = true;
        o.Providers.Add<BrotliCompressionProvider>();
        o.Providers.Add<GzipCompressionProvider>();
    });
    builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");
    builder.Services.AddOpenApi(o => o.AddDocumentTransformer<OpenApiTransformer>());

    var app = builder.Build();


    // ---------------- Database migration & seed ----------------
    if (app.Configuration.GetValue("Database:MigrateOnStartup", true))
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TourismDbContext>();
        await db.Database.MigrateAsync();
        await DbSeeder.SeedAsync(scope.ServiceProvider, app.Configuration, app.Logger);
    }

    // ---------------- Pipeline ----------------
    app.UseMiddleware<ExceptionHandlingMiddleware>();
    app.UseSerilogRequestLogging(o =>
    {
        o.EnrichDiagnosticContext = (diag, ctx) =>
        {
            diag.Set("UserId", ctx.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value);
            diag.Set("ClientIp", ctx.Connection.RemoteIpAddress?.ToString());
        };
    });
    app.UseMiddleware<SecurityHeadersMiddleware>();
    if (!app.Environment.IsDevelopment()) app.UseHsts();
    app.UseHttpsRedirection();
    app.UseResponseCompression();

    var storage = app.Services.GetRequiredService<IOptions<FileStorageSettings>>().Value;
    var uploadRoot = Path.GetFullPath(Path.IsPathRooted(storage.RootPath) ? storage.RootPath : Path.Combine(app.Environment.ContentRootPath, storage.RootPath));
    Directory.CreateDirectory(uploadRoot);
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(uploadRoot),
        RequestPath = storage.RequestPath,
        OnPrepareResponse = ctx =>
        {
            ctx.Context.Response.Headers.CacheControl = "public,max-age=604800";
            ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        }
    });

    app.UseCors();
    app.UseAuthentication();
    app.UseMiddleware<TokenValidationMiddleware>();
    app.UseRateLimiter();
    app.UseAuthorization();
    app.UseOutputCache();

    app.MapOpenApi();
    app.MapScalarApiReference(o => o
        .WithTitle("Visit Karnali – Tourism & Homestay Booking API")
        .AddPreferredSecuritySchemes("Bearer"));

    // ---------------- Swagger UI with JWT support ----------------
    // Reuses the /openapi/v1.json document, whose "Bearer" scheme (OpenApiTransformer)
    // enables the Authorize button: paste the access token from POST /api/login.
    app.UseSwaggerUI(o =>
    {
        o.SwaggerEndpoint("/openapi/v1.json", "Visit Karnali API v1");
        o.RoutePrefix = "swagger";
        o.DocumentTitle = "Visit Karnali – Tourism & Homestay Booking API";
        o.EnablePersistAuthorization();   // keep the token across page reloads
        o.DisplayRequestDuration();
        o.EnableTryItOutByDefault();
    });
    app.MapHealthChecks("/health");
    app.MapGet("/", () => Results.Redirect("/scalar/v1")).ExcludeFromDescription();
    app.MapControllers();

    await app.RunAsync();
}
catch (Exception ex) when (ex is not HostAbortedException)
{
    Log.Fatal(ex, "Application terminated unexpectedly");
    throw;
}
finally
{
    await Log.CloseAndFlushAsync();
}

public partial class Program;
