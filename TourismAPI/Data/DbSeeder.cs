using Microsoft.EntityFrameworkCore;
using TourismAPI.Domain;
using TourismAPI.Domain.Entities;
using TourismAPI.Infrastructure.Security;

namespace TourismAPI.Data;

/// <summary>Seeds reference data: permissions, the seven RBAC roles, a Super Administrator and site settings.</summary>
public static class DbSeeder
{
    private static readonly Dictionary<string, (string Display, string Description, string[] Permissions)> RoleDefinitions = new()
    {
        [Roles.SuperAdmin] = ("Super Administrator", "Full system access including security, backups and administrators.", []),
        [Roles.MunicipalityAdmin] = ("Municipality Administrator", "Manages the whole tourism portal on behalf of the municipality.",
            Permissions.All.Select(p => p.Code).ToArray()),
        [Roles.TourismOfficer] = ("Tourism Officer", "Verifies homestays, approves content, handles bookings, inquiries and complaints.",
        [
            Permissions.ManageDestinations, Permissions.ApproveContent, Permissions.ManageHomestays, Permissions.ApproveHomestays,
            Permissions.ManageBookings, Permissions.ManageEvents, Permissions.ManageGallery, Permissions.ManageCms,
            Permissions.ManageInquiries, Permissions.ManageComplaints, Permissions.ModerateReviews, Permissions.ViewReports
        ]),
        [Roles.ContentManager] = ("Content Manager", "Manages and publishes website content, events and galleries.",
        [
            Permissions.ManageDestinations, Permissions.ApproveContent, Permissions.ManageEvents, Permissions.ManageGallery,
            Permissions.ManageCms, Permissions.ModerateReviews
        ]),
        [Roles.DataEntryOperator] = ("Data Entry Operator", "Enters destinations, events, gallery items and articles for approval.",
        [
            Permissions.ManageDestinations, Permissions.ManageEvents, Permissions.ManageGallery, Permissions.ManageCms, Permissions.ManageHomestays
        ]),
        [Roles.HomestayOwner] = ("Homestay Owner", "Registers and manages own homestay, rooms and bookings.", []),
        [Roles.Tourist] = ("Tourist", "Books homestays, writes reviews and submits inquiries.", []),
    };

    private static readonly (string Key, string? Value, string Group, bool IsPublic)[] DefaultSettings =
    [
        ("Site.Name", "Visit Karnali", "General", true),
        ("Site.NameNepali", "कर्णाली भ्रमण", "General", true),
        ("Site.Tagline", "Heritage • Culture • Nature", "General", true),
        ("Site.Logo", null, "General", true),
        ("Contact.Address", "Karnali Province, Nepal", "Contact", true),
        ("Contact.Phone", null, "Contact", true),
        ("Contact.Email", null, "Contact", true),
        ("Social.Facebook", null, "Social", true),
        ("Social.Instagram", null, "Social", true),
        ("Social.YouTube", null, "Social", true),
        ("Social.X", null, "Social", true),
        ("Map.DefaultLatitude", "27.5000", "Map", true),
        ("Map.DefaultLongitude", "83.6800", "Map", true),
        ("Map.DefaultZoom", "12", "Map", true),
        ("Map.Provider", "OpenStreetMap", "Map", true),
        ("Booking.CancellationPolicy", "Free cancellation before the check-in date.", "Booking", true),
        ("Booking.Currency", "NPR", "Booking", true),
        ("Seo.MetaDescription", "Official tourism and homestay booking portal of Karnali Province.", "SEO", true),
        ("Seo.Keywords", "Karnali, tourism, homestay, Nepal, Rara Lake", "SEO", true),
    ];

    public static async Task SeedAsync(IServiceProvider services, IConfiguration config, ILogger logger)
    {
        var db = services.GetRequiredService<TourismDbContext>();
        var hasher = services.GetRequiredService<IPasswordHasher>();

        // Permissions
        var existingPerms = await db.Permissions.ToDictionaryAsync(p => p.Code);
        foreach (var (code, name, module) in Permissions.All)
        {
            if (existingPerms.TryGetValue(code, out var p)) { p.Name = name; p.Module = module; }
            else db.Permissions.Add(new Permission { Code = code, Name = name, Module = module });
        }
        await db.SaveChangesAsync();
        var permIds = await db.Permissions.ToDictionaryAsync(p => p.Code, p => p.Id);

        // Roles (default permissions only assigned when the role is first created, so admin changes persist)
        var existingRoles = await db.Roles.ToDictionaryAsync(r => r.Name);
        foreach (var (name, def) in RoleDefinitions)
        {
            if (existingRoles.ContainsKey(name)) continue;
            var role = new Role { Name = name, DisplayName = def.Display, Description = def.Description, IsSystem = true };
            foreach (var code in def.Permissions) role.RolePermissions.Add(new RolePermission { PermissionId = permIds[code] });
            db.Roles.Add(role);
        }
        await db.SaveChangesAsync();

        // Super administrator
        if (!await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Role.Name == Roles.SuperAdmin))
        {
            var username = config["Seed:AdminUsername"] ?? "superadmin";
            var password = config["Seed:AdminPassword"];
            if (string.IsNullOrWhiteSpace(password) || PasswordPolicy.Validate(password).Count > 0)
            {
                logger.LogWarning("Seed:AdminPassword missing or too weak – no Super Administrator was created. Set it in configuration and restart.");
            }
            else
            {
                var roleId = await db.Roles.Where(r => r.Name == Roles.SuperAdmin).Select(r => r.Id).SingleAsync();
                db.Users.Add(new User
                {
                    FullName = "Super Administrator",
                    Username = username,
                    Email = config["Seed:AdminEmail"] ?? "admin@karnali.gov.np",
                    PasswordHash = hasher.Hash(password),
                    RoleId = roleId,
                    MustChangePassword = true
                });
                await db.SaveChangesAsync();
                logger.LogWarning("Created Super Administrator '{Username}'. Change the password at first login.", username);
            }
        }

        // Site settings
        var existingKeys = await db.SiteSettings.Select(s => s.Key).ToListAsync();
        foreach (var s in DefaultSettings.Where(s => !existingKeys.Contains(s.Key)))
            db.SiteSettings.Add(new SiteSetting { Key = s.Key, Value = s.Value, Group = s.Group, IsPublic = s.IsPublic });

        // Rebrand: replace the old default site name (only if an admin hasn't customised it)
        var rename = new Dictionary<string, (string Old, string New)>
        {
            ["Site.Name"] = ("Ramgram Municipality Tourism", "Visit Karnali"),
            ["Site.NameNepali"] = ("रामग्राम नगरपालिका पर्यटन", "कर्णाली भ्रमण"),
            ["Contact.Address"] = ("Ramgram, Parasi (West Nawalparasi), Nepal", "Karnali Province, Nepal"),
            ["Seo.MetaDescription"] = ("Official tourism and homestay booking portal of Ramgram Municipality.", "Official tourism and homestay booking portal of Karnali Province."),
            ["Seo.Keywords"] = ("Ramgram, tourism, homestay, Nepal, Parasi", "Karnali, tourism, homestay, Nepal, Rara Lake"),
        };
        foreach (var setting in await db.SiteSettings.Where(s => rename.Keys.Contains(s.Key)).ToListAsync())
            if (setting.Value == rename[setting.Key].Old) setting.Value = rename[setting.Key].New;

        // Rebrand: move the seeded admin account off the old ramgram.gov.np address (skipped if the new one is taken)
        const string oldAdminEmail ="admin@ramgram.gov.np";
        var newAdminEmail = config["Seed:AdminEmail"] ?? "admin@karnali.gov.np";
        var oldAdmin = await db.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Email == oldAdminEmail);
        if (oldAdmin is not null && !await db.Users.IgnoreQueryFilters().AnyAsync(u => u.Email == newAdminEmail))
        {
            oldAdmin.Email = newAdminEmail;
            logger.LogInformation("Changed admin email {Old} to {New}", oldAdminEmail, newAdminEmail);
        }
        await db.SaveChangesAsync();
    }
}
