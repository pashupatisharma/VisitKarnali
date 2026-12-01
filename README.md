# Ramgram Municipality – Tourism & Homestay Booking API

Backend for the **Web-Based Tourism and Homestay Booking Management System** described in `Specification.docx`
(Apogee IT Solution Pvt. Ltd. proposal, FY 2083/084).

**Stack:** ASP.NET Core 10 Web API · C# · EF Core 10 (Repository + Unit of Work) · Microsoft SQL Server · JWT + RBAC · Serilog · OpenAPI/Scalar

## Quick start (development)

```powershell
cd TourismAPI
dotnet user-secrets set "Jwt:SecretKey" "<random string, 32+ chars>"
dotnet user-secrets set "Seed:AdminPassword" "<Strong@Password1>"
dotnet run --launch-profile http
```

* API docs (Scalar UI): http://localhost:5276/scalar/v1 — OpenAPI JSON: `/openapi/v1.json`
* Health check: `/health`
* On startup the database is migrated and seeded (7 roles, 17 permissions, site settings, a `superadmin` account that must change its password at first login).
* Connection string `ConnectionStrings:TourismDb` defaults to `.\SQLEXPRESS` / database `RamgramTourism`.
* `Database:CompatibilityLevel` is `120` (SQL Server 2014, matching the dev server). Set `130`+ on SQL Server 2016 or newer.
* EF tooling: `dotnet tool restore` then `dotnet ef migrations add <Name> --project TourismAPI --output-dir Data/Migrations`.

## Specification coverage

| Spec item | Implementation |
|---|---|
| Ch.8 database (TourismDestination, HomestayMaster, RoomMaster, BookingMaster, UserMaster, RoleMaster, EventMaster, GalleryMaster) | `Domain/Entities`, `Data/TourismDbContext.cs` (+ audit columns, soft delete, indexes, check constraints) |
| Ch.9 example routes | `GET /api/tourism/destination`, `GET /api/tourism/detail/{id}`, `GET /api/homestay/list`, `POST /api/booking/create`, `POST /api/login`, `GET /api/gallery`, `GET /api/event`, `GET /api/dashboard` |
| M1 Public portal | destinations/categories, packages, cuisine & handicrafts, transport, emergency contacts, event calendar, gallery, videos, maps, global search (`/api/search`) |
| M2 Homestay registration | owner self-registration → property registration → municipality verification (`/decision`) → publish; owner dashboard |
| M3 Booking | availability calendar, request, owner accept/reject (+ alternative suggestion), confirmation locks dates (overlapping requests auto-declined), cancellation, check-in, check-out, history, payment status |
| M4 Inquiry | public inquiry, reply (e-mailed), owner/staff scoping |
| M5 Reviews | verified-stay reviews only (completed booking), moderation, owner response, rating recalculation |
| M6 Events | events/festivals/promotions, registration with capacity, banners |
| M7 Gallery | photo/video upload, albums, automatic thumbnails, YouTube/Vimeo links |
| M8 CMS | news, notices, articles, blogs, pages, downloads, site settings |
| M9 Users | user CRUD, role assignment, permission management per role, admin password reset, unlock |
| M10 Reports | visitor stats, bookings, monthly tourism, destination popularity, occupancy, user activity, inquiries, event participation, complaints — JSON or `?format=csv` |
| Ch.11 workflows | tourism content approval, homestay booking (a–i), complaint management (submit → review → assign → progress → resolve → close → feedback) |
| Ch.12 integrations | `IPaymentGateway` (eSewa/Khalti/ConnectIPS/QR), `ISmsGateway`, SMTP e-mail gateway (queued, logged) |
| Ch.14 security | JWT access + rotating refresh tokens (reuse detection), session timeout, BCrypt, password complexity, lockout after 5 failures, rate limiting, RBAC + permissions, audit trail, login history, IP logging, HTML sanitizing (XSS), parameterised SQL, upload validation (extension + magic bytes + re-encode), private storage for documents, security headers, CORS allow-list |
| Ch.15 hosting/backup | IIS `web.config`, Serilog rolling logs, scheduled daily differential / weekly full / monthly archive backups with verification + retention, on-demand backup endpoint |
| Ch.6 stored procedures | `sp_GetDashboardSummary`, `sp_MonthlyTourismReport`, `sp_HomestayOccupancyReport` (for SSRS / DBA use) |

## Roles

Super Administrator · Municipality Administrator · Tourism Officer · Content Manager · Data Entry Operator · Homestay Owner · Tourist.
Staff permissions are editable via `PUT /api/roles/{id}/permissions`; owners and tourists are scoped by ownership.

## Production checklist

* Provide `Jwt:SecretKey`, `Seed:AdminPassword`, SMTP settings and the connection string via environment variables or a non-committed `appsettings.Production.json`.
* Set `Security:AllowedOrigins` and `App:FrontendBaseUrl` to the Angular site URL.
* Enable `Backup:Enabled` and point `Backup:Directory` to a folder the SQL Server service account can write to; copy backups off-site.
* Bind an SSL certificate in IIS (HSTS is enabled outside Development).

## Frontend

The Angular 22 portal lives in `TourismPortal/` – public tourism site, homestay booking, owner portal and administration. See `TourismPortal/README.md`. Run the API, then `cd TourismPortal; npm install; npm start` and open http://localhost:4200.
