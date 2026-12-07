import { Routes } from '@angular/router';
import { authGuard, guestGuard, ownerGuard, permissionGuard, staffGuard } from './core/guards';
import { AdminLayout } from './layout/admin-layout';
import { PublicLayout } from './layout/public-layout';
import { CRUD_CONFIGS } from './features/admin/crud-configs';

const pub = () => import('./features/public/public-pages');
const tour = () => import('./features/public/tourism-pages');
const hs = () => import('./features/public/homestay-pages');
const acc = () => import('./features/public/account-pages');
const adm = () => import('./features/admin/admin-pages');
const admHs = () => import('./features/admin/homestay-admin');
const admContent = () => import('./features/admin/content-admin');
const admSvc = () => import('./features/admin/service-admin');
const admSys = () => import('./features/admin/system-admin');

/** Spec Chapter 32 – Proposed Screen List. */
export const routes: Routes = [
  // ---------------- Public portal ----------------
  {
    path: '',
    component: PublicLayout,
    children: [
      { path: '', loadComponent: () => pub().then(m => m.HomePage) },
      { path: 'search', loadComponent: () => pub().then(m => m.SearchPage) },
      { path: 'destinations', loadComponent: () => tour().then(m => m.DestinationListPage) },
      { path: 'religious-sites', loadComponent: () => tour().then(m => m.DestinationListPage), data: { category: 'Religious', titleKey: 'nav.religiousSites' } },
      { path: 'historical-sites', loadComponent: () => tour().then(m => m.DestinationListPage), data: { category: 'Historical', titleKey: 'nav.historicalSites' } },
      { path: 'destinations/:slug', loadComponent: () => tour().then(m => m.DestinationDetailPage) },
      { path: 'packages', loadComponent: () => tour().then(m => m.PackagesPage) },
      { path: 'map', loadComponent: () => tour().then(m => m.MapPage) },
      { path: 'travel-info', loadComponent: () => tour().then(m => m.TravelInfoPage) },
      { path: 'events', loadComponent: () => tour().then(m => m.EventListPage) },
      { path: 'festivals', loadComponent: () => tour().then(m => m.EventListPage), data: { type: 'Festival', titleKey: 'nav.festivals' } },
      { path: 'events/:slug', loadComponent: () => tour().then(m => m.EventDetailPage) },
      { path: 'gallery', loadComponent: () => pub().then(m => m.GalleryPage) },
      { path: 'videos', loadComponent: () => pub().then(m => m.VideoGalleryPage) },
      { path: 'news', loadComponent: () => pub().then(m => m.NewsListPage) },
      { path: 'news/:slug', loadComponent: () => pub().then(m => m.PostPage) },
      { path: 'page/:slug', loadComponent: () => pub().then(m => m.PostPage) },
      { path: 'about', loadComponent: () => pub().then(m => m.PostPage), data: { slug: 'about' } },
      { path: 'contact', loadComponent: () => pub().then(m => m.ContactPage) },
      { path: 'downloads', loadComponent: () => pub().then(m => m.DownloadsPage) },
      { path: 'complaints', loadComponent: () => pub().then(m => m.ComplaintPage) },
      { path: 'homestays', loadComponent: () => hs().then(m => m.HomestayListPage) },
      { path: 'homestays/:slug', loadComponent: () => hs().then(m => m.HomestayDetailPage) },
      { path: 'homestays/:slug/book', loadComponent: () => hs().then(m => m.BookingFormPage) },
      { path: 'booking-status', loadComponent: () => hs().then(m => m.BookingStatusPage) },
      { path: 'login', canActivate: [guestGuard], loadComponent: () => acc().then(m => m.LoginPage) },
      { path: 'register', canActivate: [guestGuard], loadComponent: () => acc().then(m => m.RegisterPage) },
      { path: 'forgot-password', loadComponent: () => acc().then(m => m.ForgotPasswordPage) },
      { path: 'reset-password', loadComponent: () => acc().then(m => m.ResetPasswordPage) },
      { path: 'account', canActivate: [authGuard], loadComponent: () => acc().then(m => m.AccountPage) },
    ]
  },

  // ---------------- Administration ----------------
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [staffGuard],
    canActivateChild: [permissionGuard],
    children: [
      { path: '', loadComponent: () => adm().then(m => m.DashboardPage) },
      { path: 'destinations', data: { permissions: ['destinations.manage'] }, loadComponent: () => admContent().then(m => m.DestinationsAdminPage) },
      { path: 'destinations/new', data: { permissions: ['destinations.manage'] }, loadComponent: () => admContent().then(m => m.DestinationFormPage) },
      { path: 'destinations/:id', data: { permissions: ['destinations.manage'] }, loadComponent: () => admContent().then(m => m.DestinationFormPage) },
      { path: 'packages', data: { permissions: ['destinations.manage'], crud: CRUD_CONFIGS['packages'] }, loadComponent: () => adm().then(m => m.CrudPage) },
      { path: 'products', data: { permissions: ['cms.manage'], crud: CRUD_CONFIGS['products'] }, loadComponent: () => adm().then(m => m.CrudPage) },
      { path: 'transport', data: { permissions: ['cms.manage'], crud: CRUD_CONFIGS['transport'] }, loadComponent: () => adm().then(m => m.CrudPage) },
      { path: 'emergency', data: { permissions: ['cms.manage'], crud: CRUD_CONFIGS['emergency'] }, loadComponent: () => adm().then(m => m.CrudPage) },
      { path: 'banners', data: { permissions: ['events.manage'], crud: CRUD_CONFIGS['banners'] }, loadComponent: () => adm().then(m => m.CrudPage) },
      { path: 'homestays', data: { permissions: ['homestays.manage', 'homestays.approve'] }, loadComponent: () => admHs().then(m => m.HomestaysAdminPage) },
      { path: 'homestays/new', data: { permissions: ['homestays.manage'] }, loadComponent: () => admHs().then(m => m.HomestayFormPage) },
      { path: 'homestays/:id', data: { permissions: ['homestays.manage', 'homestays.approve'] }, loadComponent: () => admHs().then(m => m.HomestayFormPage) },
      {
        path: 'bookings',
        data: { permissions: ['bookings.manage'], allowSuperAdmin: true },
        loadComponent: () => admHs().then(m => m.BookingsAdminPage)
      },
      { path: 'reviews', data: { permissions: ['reviews.moderate'] }, loadComponent: () => admHs().then(m => m.ReviewsAdminPage) },
      { path: 'events', data: { permissions: ['events.manage'] }, loadComponent: () => admContent().then(m => m.EventsAdminPage) },
      { path: 'events/new', data: { permissions: ['events.manage'] }, loadComponent: () => admContent().then(m => m.EventFormPage) },
      { path: 'events/:id', data: { permissions: ['events.manage'] }, loadComponent: () => admContent().then(m => m.EventFormPage) },
      { path: 'gallery', data: { permissions: ['gallery.manage'] }, loadComponent: () => admContent().then(m => m.GalleryAdminPage) },
      { path: 'content', data: { permissions: ['cms.manage'] }, loadComponent: () => admContent().then(m => m.PostsAdminPage) },
      { path: 'content/new', data: { permissions: ['cms.manage'] }, loadComponent: () => admContent().then(m => m.PostFormPage) },
      { path: 'content/:id', data: { permissions: ['cms.manage'] }, loadComponent: () => admContent().then(m => m.PostFormPage) },
      { path: 'downloads', data: { permissions: ['cms.manage'] }, loadComponent: () => admContent().then(m => m.DownloadsAdminPage) },
      { path: 'inquiries', data: { permissions: ['inquiries.manage'] }, loadComponent: () => admSvc().then(m => m.InquiriesAdminPage) },
      { path: 'complaints', data: { permissions: ['complaints.manage'] }, loadComponent: () => admSvc().then(m => m.ComplaintsAdminPage) },
      { path: 'complaints/:id', data: { permissions: ['complaints.manage'] }, loadComponent: () => admSvc().then(m => m.ComplaintDetailPage) },
      { path: 'reports', data: { permissions: ['reports.view'] }, loadComponent: () => admSvc().then(m => m.ReportsPage) },
      { path: 'users', data: { permissions: ['users.manage'] }, loadComponent: () => admSys().then(m => m.UsersPage) },
      { path: 'roles', data: { permissions: ['roles.manage'] }, loadComponent: () => admSys().then(m => m.RolesPage) },
      { path: 'audit', data: { permissions: ['audit.view'] }, loadComponent: () => admSys().then(m => m.AuditPage) },
      { path: 'settings', data: { permissions: ['settings.manage'] }, loadComponent: () => admSys().then(m => m.SettingsPage) },
      { path: 'backups', data: { permissions: ['backups.manage'] }, loadComponent: () => admSys().then(m => m.BackupsPage) },
    ]
  },

  // ---------------- Homestay owner portal ----------------
  {
    path: 'owner',
    component: AdminLayout,
    canActivate: [ownerGuard],
    children: [
      { path: '', loadComponent: () => adm().then(m => m.OwnerDashboardPage) },
      { path: 'homestays', loadComponent: () => admHs().then(m => m.HomestaysAdminPage), data: { owner: true } },
      { path: 'homestays/new', loadComponent: () => admHs().then(m => m.HomestayFormPage), data: { owner: true } },
      { path: 'homestays/:id', loadComponent: () => admHs().then(m => m.HomestayFormPage), data: { owner: true } },
      { path: 'bookings', loadComponent: () => admHs().then(m => m.BookingsAdminPage), data: { owner: true } },
      { path: 'reviews', loadComponent: () => admHs().then(m => m.ReviewsAdminPage), data: { owner: true } },
      { path: 'inquiries', loadComponent: () => admSvc().then(m => m.InquiriesAdminPage), data: { owner: true } },
      { path: 'reports', loadComponent: () => admSvc().then(m => m.ReportsPage), data: { owner: true } },
    ]
  },

  { path: '**', loadComponent: () => pub().then(m => m.NotFoundPage) }
];
