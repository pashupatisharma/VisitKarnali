import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, interval, startWith, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { SiteService } from '../core/site.service';
import { NotificationDto, Paged } from '../core/models';

interface MenuItem {
  label: string;
  icon: string;
  link: string;
  /** Shown if the user has ANY of these permissions (empty = all staff). */
  perms?: string[];
  exact?: boolean;
}

const ADMIN_MENU: { section: string; items: MenuItem[] }[] = [
  { section: 'Overview', items: [{ label: 'Dashboard', icon: 'bi-speedometer2', link: '/admin', exact: true }] },
  {
    section: 'Tourism', items: [
      { label: 'Destinations', icon: 'bi-geo-alt', link: '/admin/destinations', perms: ['destinations.manage'] },
      { label: 'Tour Packages', icon: 'bi-suitcase-lg', link: '/admin/packages', perms: ['destinations.manage'] },
      { label: 'Cuisine & Handicrafts', icon: 'bi-basket', link: '/admin/products', perms: ['cms.manage'] },
      { label: 'Transport', icon: 'bi-bus-front', link: '/admin/transport', perms: ['cms.manage'] },
      { label: 'Emergency Contacts', icon: 'bi-telephone-plus', link: '/admin/emergency', perms: ['cms.manage'] },
    ]
  },
  {
    section: 'Homestays', items: [
      { label: 'Homestay Approval', icon: 'bi-house-check', link: '/admin/homestays', perms: ['homestays.manage', 'homestays.approve'] },
      { label: 'Bookings', icon: 'bi-calendar-check', link: '/admin/bookings', perms: ['bookings.manage'] },
      { label: 'Reviews', icon: 'bi-star', link: '/admin/reviews', perms: ['reviews.moderate'] },
    ]
  },
  {
    section: 'Content', items: [
      { label: 'Events & Festivals', icon: 'bi-calendar-event', link: '/admin/events', perms: ['events.manage'] },
      { label: 'Banners', icon: 'bi-images', link: '/admin/banners', perms: ['events.manage'] },
      { label: 'Gallery', icon: 'bi-camera', link: '/admin/gallery', perms: ['gallery.manage'] },
      { label: 'News & Articles', icon: 'bi-newspaper', link: '/admin/content', perms: ['cms.manage'] },
      { label: 'Downloads', icon: 'bi-download', link: '/admin/downloads', perms: ['cms.manage'] },
    ]
  },
  {
    section: 'Citizen Services', items: [
      { label: 'Inquiries', icon: 'bi-chat-dots', link: '/admin/inquiries', perms: ['inquiries.manage'] },
      { label: 'Complaints', icon: 'bi-megaphone', link: '/admin/complaints', perms: ['complaints.manage'] },
    ]
  },
  {
    section: 'Analytics', items: [{ label: 'Reports', icon: 'bi-bar-chart-line', link: '/admin/reports', perms: ['reports.view'] }]
  },
  {
    section: 'Administration', items: [
      { label: 'Users', icon: 'bi-people', link: '/admin/users', perms: ['users.manage'] },
      { label: 'Roles & Permissions', icon: 'bi-shield-lock', link: '/admin/roles', perms: ['roles.manage'] },
      { label: 'Audit Trail', icon: 'bi-journal-text', link: '/admin/audit', perms: ['audit.view'] },
      { label: 'Settings', icon: 'bi-gear', link: '/admin/settings', perms: ['settings.manage'] },
      { label: 'Backups', icon: 'bi-database-check', link: '/admin/backups', perms: ['backups.manage'] },
    ]
  }
];

const OWNER_MENU: { section: string; items: MenuItem[] }[] = [
  {
    section: 'My Homestay', items: [
      { label: 'Dashboard', icon: 'bi-speedometer2', link: '/owner', exact: true },
      { label: 'My Homestays', icon: 'bi-house-heart', link: '/owner/homestays' },
      { label: 'Bookings', icon: 'bi-calendar-check', link: '/owner/bookings' },
      { label: 'Inquiries', icon: 'bi-chat-dots', link: '/owner/inquiries' },
      { label: 'Reviews', icon: 'bi-star', link: '/owner/reviews' },
      { label: 'Reports', icon: 'bi-bar-chart-line', link: '/owner/reports' },
    ]
  }
];

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell" [class.collapsed]="collapsed()">
      <aside class="sidebar" [class.open]="sidebarOpen()">
        <a routerLink="/" class="brand">
          <img [src]="site.logo()" alt="" width="38" height="38" class="object-fit-contain">
          <span class="brand-text">
            <b>{{ site.siteName() }}</b>
            <small>{{ auth.isOwner() ? 'Owner Portal' : 'Administration' }}</small>
          </span>
        </a>
        <nav class="side-nav thin-scroll" (click)="sidebarOpen.set(false)">
          @for (group of menu(); track group.section) {
            <div class="side-section">{{ group.section }}</div>
            @for (item of group.items; track item.link) {
              <a class="side-link" [routerLink]="item.link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: !!item.exact }" [attr.title]="collapsed() ? item.label : null">
                <i class="bi" [class]="item.icon"></i><span>{{ item.label }}</span>
              </a>
            }
          }
        </nav>
        <div class="side-user">
          <span class="avatar">{{ initials() }}</span>
          <span class="side-user-text">
            <b>{{ auth.user()?.fullName }}</b>
            <small>{{ auth.user()?.roleDisplayName }}</small>
          </span>
          <button class="btn btn-link side-logout" (click)="auth.logout()" title="Logout" aria-label="Logout"><i class="bi bi-box-arrow-right"></i></button>
        </div>
      </aside>
      @if (sidebarOpen()) { <div class="sidebar-backdrop d-lg-none" (click)="sidebarOpen.set(false)"></div> }

      <div class="content">
        <header class="topbar">
          <button class="btn btn-light btn-icon d-lg-none" (click)="sidebarOpen.set(true)" aria-label="Open menu"><i class="bi bi-list"></i></button>
          <button class="btn btn-light btn-icon d-none d-lg-inline-flex" (click)="toggleCollapsed()" aria-label="Collapse menu"><i class="bi" [class.bi-layout-sidebar-inset]="!collapsed()" [class.bi-layout-sidebar]="collapsed()"></i></button>
          <div class="page-meta min-w-0">
            <div class="crumbs">{{ current().section }}</div>
            <div class="title text-truncate">{{ current().label }}</div>
          </div>
          <div class="d-flex align-items-center gap-2 ms-auto">
            <a routerLink="/" class="btn btn-light d-none d-md-inline-flex align-items-center gap-2" title="View public site"><i class="bi bi-globe2"></i><span class="small">View site</span></a>
            <div class="dropdown">
              <button class="btn btn-light btn-icon position-relative" (click)="toggleNotifications()" aria-label="Notifications">
                <i class="bi bi-bell"></i>
                @if (unread() > 0) { <span class="notif-dot">{{ unread() > 9 ? '9+' : unread() }}</span> }
              </button>
              @if (showNotifications()) {
                <div class="dropdown-menu dropdown-menu-end show p-0 notif-menu">
                  <div class="d-flex justify-content-between align-items-center px-3 py-3 border-bottom">
                    <b>Notifications</b>
                    <button class="btn btn-link btn-sm p-0 text-decoration-none" (click)="markAllRead()">Mark all read</button>
                  </div>
                  <div class="notif-list">
                    @for (n of notifications(); track n.id) {
                      <a class="notif-item" [class.unread]="!n.isRead" (click)="openNotification(n)">
                        <span class="notif-icon"><i class="bi bi-bell"></i></span>
                        <span class="min-w-0"><b class="d-block">{{ n.title }}</b><span class="text-body-secondary">{{ n.message }}</span></span>
                      </a>
                    } @empty {
                      <div class="p-4 text-center small text-body-secondary"><i class="bi bi-bell-slash fs-3 d-block mb-1"></i>You're all caught up</div>
                    }
                  </div>
                </div>
              }
            </div>
            <div class="dropdown">
              <button class="btn btn-light user-btn" (click)="showUser.set(!showUser())">
                <span class="avatar sm">{{ initials() }}</span>
                <span class="d-none d-md-flex flex-column text-start lh-sm">
                  <b class="small">{{ auth.user()?.fullName }}</b>
                  <small class="text-body-secondary" style="font-size:.72rem">{{ auth.user()?.roleDisplayName }}</small>
                </span>
                <i class="bi bi-chevron-down small ms-1"></i>
              </button>
              @if (showUser()) {
                <ul class="dropdown-menu dropdown-menu-end show" (click)="showUser.set(false)">
                  <li><a class="dropdown-item" routerLink="/account"><i class="bi bi-person me-2"></i>My profile</a></li>
                  <li><a class="dropdown-item" routerLink="/account" fragment="password"><i class="bi bi-key me-2"></i>Change password</a></li>
                  <li><hr class="dropdown-divider"></li>
                  <li><button class="dropdown-item text-danger" (click)="auth.logout()"><i class="bi bi-box-arrow-right me-2"></i>Logout</button></li>
                </ul>
              }
            </div>
          </div>
        </header>
        @if (auth.user()?.mustChangePassword) {
          <div class="alert alert-warning rounded-0 mb-0 py-2 small">
            <i class="bi bi-exclamation-triangle me-1"></i>You are using a temporary password. <a routerLink="/account" fragment="password">Change it now</a>.
          </div>
        }
        <main class="admin-main">
          <router-outlet />
        </main>
        <footer class="admin-foot">© {{ year }} Karnali Province · Tourism &amp; Homestay Management System</footer>
      </div>
    </div>`,
  styles: `
    :host { display: block; --sb-w: 268px; }
    .shell { display: flex; min-height: 100vh; background: #f3f5f7; }
    .shell.collapsed { --sb-w: 78px; }

    .sidebar { width: var(--sb-w); flex-shrink: 0; position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; z-index: 1040; color: #fff; transition: width .22s ease;
      background: radial-gradient(420px 260px at 0% 0%, rgba(14,94,72,.55), transparent 70%), linear-gradient(180deg, #0c2a22 0%, #0f1d2b 65%); }
    .brand { display: flex; align-items: center; gap: .7rem; padding: 1.15rem 1.15rem; color: #fff; text-decoration: none; border-bottom: 1px solid rgba(255,255,255,.07); white-space: nowrap; overflow: hidden; }
    .brand img { flex-shrink: 0; }
    .brand-text { display: flex; flex-direction: column; line-height: 1.2; }
    .brand-text b { font-size: .98rem; letter-spacing: -.01em; }
    .brand-text small { color: rgba(255,255,255,.5); font-size: .74rem; }
    .side-nav { flex: 1; overflow-y: auto; overflow-x: hidden; padding: .5rem .75rem 1rem; }
    .side-section { font-size: .66rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,255,255,.38); padding: 1.1rem .75rem .45rem; white-space: nowrap; }
    .side-link { position: relative; display: flex; align-items: center; gap: .8rem; color: rgba(255,255,255,.7); padding: .58rem .8rem; border-radius: 10px; text-decoration: none; font-size: .9rem; font-weight: 500; white-space: nowrap; transition: background .15s, color .15s; margin-bottom: 2px; }
    .side-link i { font-size: 1.05rem; width: 1.2rem; text-align: center; flex-shrink: 0; }
    .side-link:hover { background: rgba(255,255,255,.06); color: #fff; }
    .side-link.active { color: #fff; background: linear-gradient(90deg, rgba(34,160,118,.35), rgba(34,160,118,.08)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06); }
    .side-link.active::before { content: ''; position: absolute; left: -.75rem; top: 20%; bottom: 20%; width: 4px; border-radius: 0 4px 4px 0; background: var(--rt-accent); }
    .side-link.active i { color: #6ee7b7; }
    .side-user { display: flex; align-items: center; gap: .7rem; margin: .75rem; padding: .7rem; border-radius: 14px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08); white-space: nowrap; overflow: hidden; }
    .side-user-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
    .side-user-text b { font-size: .85rem; overflow: hidden; text-overflow: ellipsis; }
    .side-user-text small { color: rgba(255,255,255,.5); font-size: .72rem; overflow: hidden; text-overflow: ellipsis; }
    .side-logout { margin-left: auto; color: rgba(255,255,255,.6); padding: .2rem .4rem; }
    .side-logout:hover { color: #fff; }
    .avatar { width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; font-size: .85rem; color: #fff; background: linear-gradient(135deg, var(--rt-accent), #c2410c); }
    .avatar.sm { width: 32px; height: 32px; border-radius: 10px; font-size: .75rem; }

    .collapsed .brand-text, .collapsed .side-link span, .collapsed .side-user-text, .collapsed .side-logout { display: none; }
    .collapsed .side-section { font-size: 0; padding: .6rem 0; border-top: 1px solid rgba(255,255,255,.07); margin: .4rem .5rem 0; }
    .collapsed .side-link { justify-content: center; padding: .7rem 0; }
    .collapsed .brand { justify-content: center; padding-left: 0; padding-right: 0; }
    .collapsed .side-user { justify-content: center; padding: .5rem 0; }

    .content { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .topbar { position: sticky; top: 0; z-index: 1020; display: flex; align-items: center; gap: .85rem; padding: .7rem 1.5rem; min-height: 68px; background: rgba(255,255,255,.88); backdrop-filter: saturate(180%) blur(12px); border-bottom: 1px solid #e8ebef; }
    .page-meta .crumbs { font-size: .72rem; font-weight: 600; text-transform: uppercase; letter-spacing: .1em; color: var(--rt-muted); }
    .page-meta .title { font-weight: 800; font-size: 1.05rem; color: var(--rt-ink); }
    .user-btn { display: flex; align-items: center; gap: .55rem; padding: .3rem .6rem .3rem .3rem; border-radius: 12px; }
    .notif-dot { position: absolute; top: -3px; right: -3px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 999px; background: #ef4444; color: #fff; font-size: .65rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; border: 2px solid #fff; }
    .notif-menu { width: 360px; max-width: calc(100vw - 2rem); right: 0; left: auto; overflow: hidden; }
    .notif-list { max-height: 420px; overflow-y: auto; }
    .notif-item { display: flex; gap: .75rem; padding: .8rem 1rem; font-size: .85rem; border-bottom: 1px solid var(--rt-line); cursor: pointer; text-decoration: none; color: inherit; }
    .notif-item:hover { background: #f7faf9; }
    .notif-item.unread { background: #f3faf7; }
    .notif-icon { width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--rt-primary-soft); color: var(--rt-primary); }
    .admin-main { flex: 1; padding: 1.75rem; }
    .admin-foot { padding: 1rem 1.75rem; font-size: .78rem; color: var(--rt-muted); border-top: 1px solid #e8ebef; }

    @media (max-width: 991.98px) {
      .sidebar { position: fixed; left: calc(-1 * var(--sb-w) - 10px); transition: left .22s ease; box-shadow: var(--rt-shadow-lg); }
      .sidebar.open { left: 0; }
      .shell.collapsed { --sb-w: 268px; }
      .collapsed .brand-text, .collapsed .side-link span, .collapsed .side-user-text, .collapsed .side-logout { display: revert; }
      .sidebar-backdrop { position: fixed; inset: 0; background: rgba(15,29,43,.5); backdrop-filter: blur(2px); z-index: 1030; }
      .topbar { padding: .6rem 1rem; }
      .admin-main { padding: 1.1rem; }
    }`
})
export class AdminLayout implements OnInit {
  protected auth = inject(AuthService);
  protected site = inject(SiteService);
  private api = inject(ApiService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  sidebarOpen = signal(false);
  collapsed = signal(this.readCollapsed());
  year = new Date().getFullYear();
  private url = signal(this.router.url);

  initials = computed(() => (this.auth.user()?.fullName ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase());

  /** Section + label of the menu item matching the current URL (longest prefix wins). */
  current = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    let best = { section: this.auth.isOwner() ? 'Owner Portal' : 'Administration', label: 'Dashboard', len: 0 };
    for (const g of this.menu())
      for (const i of g.items)
        if ((path === i.link || path.startsWith(i.link + '/')) && i.link.length > best.len)
          best = { section: g.section, label: i.label, len: i.link.length };
    if (path === '/account') best = { section: 'Account', label: 'My profile', len: 0 };
    return best;
  });
  showUser = signal(false);
  showNotifications = signal(false);
  unread = signal(0);
  notifications = signal<NotificationDto[]>([]);

  menu = computed(() => {
    if (this.auth.isOwner()) return OWNER_MENU;
    return ADMIN_MENU
      .map(g => ({ ...g, items: g.items.filter(i => !i.perms || this.auth.hasAnyPermission(i.perms)) }))
      .filter(g => g.items.length > 0);
  });

  ngOnInit() {
    interval(60_000).pipe(startWith(0), switchMap(() => this.api.get<number>('/api/notifications/unread-count')), takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: n => this.unread.set(n), error: () => {} });
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { this.showNotifications.set(false); this.showUser.set(false); this.url.set(this.router.url); });
  }

  toggleCollapsed() {
    this.collapsed.set(!this.collapsed());
    try { localStorage.setItem('rt.sidebar', this.collapsed() ? '1' : '0'); } catch { /* storage unavailable */ }
  }

  private readCollapsed() {
    try { return localStorage.getItem('rt.sidebar') === '1'; } catch { return false; }
  }

  toggleNotifications() {
    this.showNotifications.set(!this.showNotifications());
    if (this.showNotifications())
      this.api.get<Paged<NotificationDto>>('/api/notifications', { pageSize: 15 }).subscribe(p => this.notifications.set(p.items));
  }

  openNotification(n: NotificationDto) {
    if (!n.isRead) {
      this.api.post(`/api/notifications/${n.id}/read`)
        .subscribe(() => this.unread.update(u => Math.max(0, u - 1)));
    }
  
    this.showNotifications.set(false);
  
    if (n.link) {
      let link = n.link;
  
      if (this.auth.isOwner()) {
        link = link.replace(/^\/admin/, '/owner');
      } else {
        // SuperAdmin and other staff should open admin pages
        link = link.replace(/^\/owner/, '/admin');
      }
  
      this.router.navigateByUrl(link).catch(() => {
        console.warn('Notification destination not found:', link);
      });
    }
  }

  markAllRead() {
    this.api.post('/api/notifications/read-all').subscribe(() => {
      this.unread.set(0);
      this.notifications.update(list => list.map(n => ({ ...n, isRead: true })));
    });
  }
}
