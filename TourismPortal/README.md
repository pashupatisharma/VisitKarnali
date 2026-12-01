# Ramgram Tourism Portal (Angular frontend)

Angular 22 frontend for the **Web-Based Tourism and Homestay Booking Management System** (see `../Specification.docx`).
It talks to the ASP.NET Core 10 API in `../TourismAPI`.

**Stack:** Angular 22 (standalone components, signals, zoneless) · Bootstrap 5 + Bootstrap Icons · Leaflet + OpenStreetMap (GIS) · Chart.js

## Run locally

```powershell
# 1. API (from ../TourismAPI)
dotnet run (or IIS Express)                # https://localhost:44328

# 2. Portal
npm install
npm start                                  # http://localhost:4200 – /api and /uploads are proxied to the API (proxy.conf.json)
```

Log in at `/login` with the seeded `superadmin` account (password from the API's `Seed:AdminPassword`).

## Structure

```
src/app/
  core/       models (API DTOs), ApiService, apiResource (safe httpResource), AuthService (JWT + refresh),
              interceptors, guards, i18n (English / Nepali), SiteService (settings, SEO meta, visitor tracking)
  shared/     pipes, pager, stars, status badges, image upload, Leaflet map, Chart.js wrapper, page header
  layout/     public layout (header, footer), admin layout (permission-aware sidebar, notifications)
  features/
    public/   home, destinations, religious/historical sites, destination detail, packages, GIS map, travel info,
              events/festivals + calendar, gallery, videos, news, pages, contact, downloads, complaints,
              homestay search, homestay detail + availability calendar, booking form, booking status/cancel/review,
              login, register, password reset, my account
    admin/    dashboard, destinations (approval workflow), packages / cuisine / transport / emergency / banners
              (config-driven CRUD), homestay verification + rooms + photos, bookings, reviews, events, gallery,
              CMS posts, downloads, inquiries, complaint workflow, reports (+CSV), users, roles & permissions,
              audit trail, settings, backups. The /owner area reuses these screens scoped to the owner's homestays.
```

## Screens (Spec Chapter 32)

| Public portal | Homestay portal | Administration |
|---|---|---|
| Home `/` | Homestay list `/homestays` | Login `/login` |
| Destination list `/destinations` | Homestay & room details `/homestays/:slug` | Dashboard `/admin` |
| Destination details `/destinations/:slug` | Booking form `/homestays/:slug/book` | User management `/admin/users` |
| Religious sites `/religious-sites` | Booking status `/booking-status` | Tourism management `/admin/destinations` |
| Historical sites `/historical-sites` | Review & rating (booking status / my account) | Homestay approval `/admin/homestays` |
| Festival page `/festivals` | Inquiry form (homestay page, `/contact`) | Booking management `/admin/bookings` |
| Gallery `/gallery`, Video gallery `/videos` | Owner portal `/owner` | Event management `/admin/events` |
| Contact `/contact` | | Gallery management `/admin/gallery` |
| Search results `/search` | | Complaint management `/admin/complaints` |
| GIS map `/map` | | Reports `/admin/reports` |
| | | Settings `/admin/settings` |

## Production build & IIS deployment

```powershell
npm run build            # output: dist/TourismPortal/browser
```

* Copy `dist/TourismPortal/browser` to the IIS site. `web.config` (from `public/`) rewrites deep links to `index.html`
  and needs the **IIS URL Rewrite** module.
* Same-domain hosting (recommended): host the API as an IIS application at `/api` … or set `apiUrl` in
  `src/environments/environment.prod.ts` to the API origin and add that origin to the API's `Security:AllowedOrigins`.
* Set the API's `App:FrontendBaseUrl` to the portal URL (used in password-reset e-mails and share links).

## Notes

* Content is bilingual: each record has English and Nepali fields; the language toggle switches UI text and content.
* SEO: page titles, descriptions and OpenGraph tags are set per page. For server-side rendering add `@angular/ssr` later.
* Map tiles come from openstreetmap.org; for heavy production traffic use a tile provider or self-hosted tiles.
