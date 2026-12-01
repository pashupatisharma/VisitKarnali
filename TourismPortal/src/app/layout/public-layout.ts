import { apiResource } from '../core/api-resource';
import { Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { apiUrl } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { BilingualPipe, I18nService, TranslatePipe } from '../core/i18n';
import { EmergencyContactDto } from '../core/models';
import { SiteService } from '../core/site.service';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslatePipe, BilingualPipe],
  template: `
    <a class="visually-hidden-focusable position-absolute p-2 bg-white" href="#main">Skip to content</a>

    <div class="topbar d-none d-md-block">
      <div class="container d-flex justify-content-between align-items-center">
        <span><i class="bi bi-geo-alt-fill me-1 text-accent"></i>{{ site.get('Contact.Address') || 'Karnali Province, Nepal' }}</span>
        <span class="d-flex gap-4 align-items-center">
          @if (site.get('Contact.Phone')) { <a [href]="'tel:' + site.get('Contact.Phone')"><i class="bi bi-telephone me-1"></i>{{ site.get('Contact.Phone') }}</a> }
          @if (site.get('Contact.Email')) { <a [href]="'mailto:' + site.get('Contact.Email')"><i class="bi bi-envelope me-1"></i>{{ site.get('Contact.Email') }}</a> }
          <a routerLink="/booking-status"><i class="bi bi-ticket-perforated me-1"></i>{{ 'nav.bookingStatus' | t }}</a>
          <a routerLink="/complaints"><i class="bi bi-megaphone me-1"></i>{{ 'nav.complaint' | t }}</a>
        </span>
      </div>
    </div>

    <nav class="navbar navbar-expand-lg site-nav sticky-top" [class.scrolled]="scrolled()">
      <div class="container">
        <a class="navbar-brand d-flex align-items-center gap-2 me-lg-4" routerLink="/">
          <img [src]="site.logo()" alt="" width="44" height="44" class="object-fit-contain">
          <span class="lh-sm">
            <span class="brand-name d-block">{{ site.siteName() | bi: site.get('Site.NameNepali') }}</span>
            <small class="brand-tag">{{ site.get('Site.Tagline') || 'Heritage • Culture • Nature' }}</small>
          </span>
        </a>
        <button class="navbar-toggler border-0 shadow-none" type="button" (click)="menuOpen.set(!menuOpen())" aria-label="Toggle navigation" [attr.aria-expanded]="menuOpen()">
          <i class="bi fs-2" [class.bi-list]="!menuOpen()" [class.bi-x-lg]="menuOpen()"></i>
        </button>
        <div class="collapse navbar-collapse" [class.show]="menuOpen()" (click)="closeOnLink($event)">
          <ul class="navbar-nav mx-auto">
            <li class="nav-item"><a class="nav-link" routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">{{ 'nav.home' | t }}</a></li>
            <li class="nav-item dropdown" (mouseleave)="open.set('')">
              <a class="nav-link dropdown-toggle" role="button" (click)="toggle('dest')" (mouseenter)="hover('dest')">{{ 'nav.destinations' | t }}</a>
              <ul class="dropdown-menu mega" [class.show]="open() === 'dest'">
                <li><a class="dropdown-item" routerLink="/destinations"><i class="bi bi-compass"></i><span>{{ 'nav.destinations' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/religious-sites"><i class="bi bi-brightness-alt-high"></i><span>{{ 'nav.religiousSites' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/historical-sites"><i class="bi bi-bank"></i><span>{{ 'nav.historicalSites' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/packages"><i class="bi bi-suitcase-lg"></i><span>{{ 'nav.packages' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/map"><i class="bi bi-map"></i><span>{{ 'nav.map' | t }}</span></a></li>
              </ul>
            </li>
            <li class="nav-item"><a class="nav-link" routerLink="/homestays" routerLinkActive="active">{{ 'nav.homestays' | t }}</a></li>
            <li class="nav-item dropdown" (mouseleave)="open.set('')">
              <a class="nav-link dropdown-toggle" role="button" (click)="toggle('events')" (mouseenter)="hover('events')">{{ 'nav.events' | t }}</a>
              <ul class="dropdown-menu mega" [class.show]="open() === 'events'">
                <li><a class="dropdown-item" routerLink="/events"><i class="bi bi-calendar-event"></i><span>{{ 'nav.events' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/festivals"><i class="bi bi-balloon"></i><span>{{ 'nav.festivals' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/news"><i class="bi bi-newspaper"></i><span>{{ 'nav.news' | t }}</span></a></li>
              </ul>
            </li>
            <li class="nav-item dropdown" (mouseleave)="open.set('')">
              <a class="nav-link dropdown-toggle" role="button" (click)="toggle('gallery')" (mouseenter)="hover('gallery')">{{ 'nav.gallery' | t }}</a>
              <ul class="dropdown-menu mega" [class.show]="open() === 'gallery'">
                <li><a class="dropdown-item" routerLink="/gallery"><i class="bi bi-images"></i><span>{{ 'home.photoGallery' | t }}</span></a></li>
                <li><a class="dropdown-item" routerLink="/videos"><i class="bi bi-play-btn"></i><span>{{ 'nav.videos' | t }}</span></a></li>
              </ul>
            </li>
            <li class="nav-item"><a class="nav-link" routerLink="/travel-info" routerLinkActive="active">{{ 'nav.travelInfo' | t }}</a></li>
            <li class="nav-item"><a class="nav-link" routerLink="/about" routerLinkActive="active">{{ 'nav.about' | t }}</a></li>
            <li class="nav-item"><a class="nav-link" routerLink="/contact" routerLinkActive="active">{{ 'nav.contact' | t }}</a></li>
          </ul>
          <div class="d-flex align-items-center gap-2 nav-actions">
            <a class="btn btn-light btn-icon" routerLink="/search" aria-label="Search"><i class="bi bi-search"></i></a>
            <button class="btn btn-light lang-btn" (click)="i18n.toggle()" [attr.aria-label]="'Switch language'">
              <i class="bi bi-translate me-1"></i>{{ i18n.lang() === 'en' ? 'नेपाली' : 'EN' }}
            </button>
            @if (auth.user(); as u) {
              <div class="dropdown" (mouseleave)="open.set('')">
                <button class="btn btn-soft d-flex align-items-center gap-2 user-btn" (click)="toggle('user')">
                  <span class="avatar">{{ initials(u.fullName) }}</span><span class="d-lg-none d-xl-inline">{{ u.fullName.split(' ')[0] }}</span>
                </button>
                <ul class="dropdown-menu dropdown-menu-end" [class.show]="open() === 'user'">
                  @if (auth.isStaff()) { <li><a class="dropdown-item" routerLink="/admin"><i class="bi bi-speedometer2 me-2"></i>{{ 'nav.dashboard' | t }}</a></li> }
                  @if (auth.isOwner()) { <li><a class="dropdown-item" routerLink="/owner"><i class="bi bi-house-gear me-2"></i>{{ 'nav.dashboard' | t }}</a></li> }
                  <li><a class="dropdown-item" routerLink="/account"><i class="bi bi-person me-2"></i>{{ 'nav.myAccount' | t }}</a></li>
                  <li><hr class="dropdown-divider"></li>
                  <li><button class="dropdown-item text-danger" (click)="auth.logout()"><i class="bi bi-box-arrow-right me-2"></i>{{ 'nav.logout' | t }}</button></li>
                </ul>
              </div>
            } @else {
              <a class="btn btn-outline-primary" routerLink="/login">{{ 'nav.login' | t }}</a>
            }
          </div>
        </div>
      </div>
    </nav>

    <main id="main">
      <router-outlet />
    </main>

    <footer class="site-footer">
      <div class="container">
        <div class="footer-cta">
          <div>
            <span class="eyebrow cta-eyebrow">{{ 'footer.planEyebrow' | t }}</span>
            <h2 class="display-font mb-1">{{ 'footer.planTitle' | t }}</h2>
            <p class="mb-0 opacity-75">{{ 'footer.planText' | t }}</p>
          </div>
          <div class="d-flex gap-2 flex-wrap">
            <a routerLink="/homestays" class="btn btn-accent btn-lg">{{ 'home.bookStay' | t }}</a>
            <a routerLink="/contact" class="btn btn-outline-light btn-lg">{{ 'nav.contact' | t }}</a>
          </div>
        </div>

        <div class="row g-4 g-lg-5 pt-5">
          <div class="col-lg-4">
            <div class="d-flex align-items-center gap-2 mb-3">
              <img [src]="site.logo()" alt="" width="46" height="46" class="object-fit-contain">
              <span class="h5 text-white mb-0">{{ site.siteName() | bi: site.get('Site.NameNepali') }}</span>
            </div>
            <p class="small">{{ site.get('Seo.MetaDescription') || ('footer.about' | t) }}</p>
            <div class="d-flex gap-2 mt-3">
              @if (site.get('Social.Facebook')) { <a class="social" [href]="site.get('Social.Facebook')" target="_blank" rel="noopener" aria-label="Facebook"><i class="bi bi-facebook"></i></a> }
              @if (site.get('Social.Instagram')) { <a class="social" [href]="site.get('Social.Instagram')" target="_blank" rel="noopener" aria-label="Instagram"><i class="bi bi-instagram"></i></a> }
              @if (site.get('Social.YouTube')) { <a class="social" [href]="site.get('Social.YouTube')" target="_blank" rel="noopener" aria-label="YouTube"><i class="bi bi-youtube"></i></a> }
              @if (site.get('Social.X')) { <a class="social" [href]="site.get('Social.X')" target="_blank" rel="noopener" aria-label="X"><i class="bi bi-twitter-x"></i></a> }
            </div>
          </div>
          <div class="col-6 col-lg-2">
            <h6>{{ 'footer.explore' | t }}</h6>
            <ul class="list-unstyled footer-links">
              <li><a routerLink="/destinations">{{ 'nav.destinations' | t }}</a></li>
              <li><a routerLink="/homestays">{{ 'nav.homestays' | t }}</a></li>
              <li><a routerLink="/events">{{ 'nav.events' | t }}</a></li>
              <li><a routerLink="/packages">{{ 'nav.packages' | t }}</a></li>
              <li><a routerLink="/map">{{ 'nav.map' | t }}</a></li>
            </ul>
          </div>
          <div class="col-6 col-lg-2">
            <h6>{{ 'footer.quickLinks' | t }}</h6>
            <ul class="list-unstyled footer-links">
              <li><a routerLink="/about">{{ 'nav.about' | t }}</a></li>
              <li><a routerLink="/booking-status">{{ 'nav.bookingStatus' | t }}</a></li>
              <li><a routerLink="/complaints">{{ 'nav.complaint' | t }}</a></li>
              <li><a routerLink="/downloads">{{ 'nav.downloads' | t }}</a></li>
              <li><a routerLink="/register" [queryParams]="{ type: 'owner' }">{{ 'footer.listHomestay' | t }}</a></li>
            </ul>
          </div>
          <div class="col-lg-4">
            <h6>{{ 'footer.contactUs' | t }}</h6>
            <ul class="list-unstyled footer-contact">
              <li><i class="bi bi-geo-alt"></i><span>{{ site.get('Contact.Address') || 'Karnali Province, Nepal' }}</span></li>
              @if (site.get('Contact.Phone')) { <li><i class="bi bi-telephone"></i><a [href]="'tel:' + site.get('Contact.Phone')">{{ site.get('Contact.Phone') }}</a></li> }
              @if (site.get('Contact.Email')) { <li><i class="bi bi-envelope"></i><a [href]="'mailto:' + site.get('Contact.Email')">{{ site.get('Contact.Email') }}</a></li> }
            </ul>
            @if (emergency.value().length) {
              <h6 class="mt-4">{{ 'footer.emergency' | t }}</h6>
              <div class="d-flex flex-wrap gap-2">
                @for (c of emergency.value().slice(0, 4); track c.id) {
                  <a class="emergency-chip" [href]="'tel:' + c.phone"><i class="bi bi-telephone-fill"></i>{{ c.name | bi: c.nameNepali }} · {{ c.phone }}</a>
                }
              </div>
            }
          </div>
        </div>
        <div class="footer-bottom">
          <span>© {{ year }} {{ site.siteName() }}. {{ 'footer.rights' | t }}</span>
          <span class="d-flex gap-3">
            <a routerLink="/page/privacy-policy">{{ 'footer.privacy' | t }}</a>
            <a routerLink="/page/terms-and-conditions">{{ 'footer.terms' | t }}</a>
            <a routerLink="/page/photo-credits">{{ 'footer.photoCredits' | t }}</a>
          </span>
        </div>
      </div>
    </footer>`,
  styles: `
    .topbar { background: var(--rt-ink); color: rgba(255,255,255,.7); font-size: .8rem; padding: .45rem 0; }
    .topbar a { color: rgba(255,255,255,.75); text-decoration: none; transition: color .15s; }
    .topbar a:hover { color: #fff; }

    .site-nav { background: rgba(255,255,255,.92); backdrop-filter: saturate(180%) blur(14px); border-bottom: 1px solid transparent; padding: .7rem 0; transition: box-shadow .2s, padding .2s, border-color .2s; }
    .site-nav.scrolled { box-shadow: 0 10px 30px -18px rgba(16,24,40,.35); border-bottom-color: var(--rt-line); padding: .45rem 0; }
    .brand-name { font-weight: 800; color: var(--rt-ink); font-size: 1.05rem; letter-spacing: -.01em; }
    .brand-tag { color: var(--rt-muted); font-size: .74rem; }
    .navbar-nav .nav-link { color: #344054; font-weight: 600; font-size: .92rem; padding: .5rem .85rem; border-radius: 999px; white-space: nowrap; cursor: pointer; transition: background .15s, color .15s; }
    .navbar-nav .nav-link:hover { color: var(--rt-primary); background: var(--rt-primary-soft); }
    .navbar-nav .nav-link.active { color: var(--rt-primary); background: var(--rt-primary-soft); }
    .dropdown-menu.mega { min-width: 250px; margin-top: .35rem; }
    .dropdown-menu.mega .dropdown-item { display: flex; align-items: center; gap: .7rem; padding: .55rem .7rem; }
    .dropdown-menu.mega .dropdown-item i { width: 32px; height: 32px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; background: var(--rt-primary-soft); color: var(--rt-primary); }
    .lang-btn { font-size: .85rem; white-space: nowrap; }
    .nav-actions .btn { white-space: nowrap; }
    .user-btn { padding: .3rem .7rem .3rem .3rem; border-radius: 999px; }
    .avatar { width: 30px; height: 30px; border-radius: 50%; background: var(--rt-primary); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: .75rem; font-weight: 700; }

    @media (min-width: 992px) and (max-width: 1399.98px) {
      .navbar-nav .nav-link { padding: .45rem .55rem; font-size: .88rem; }
      .brand-tag { display: none; }
    }
    @media (max-width: 991.98px) {
      .navbar-collapse { padding: .75rem 0 .5rem; max-height: calc(100vh - 80px); overflow-y: auto; }
      .navbar-nav .nav-link { border-radius: 10px; }
      .nav-actions { flex-wrap: wrap; padding-top: .75rem; border-top: 1px solid var(--rt-line); margin-top: .5rem; }
      .dropdown-menu.mega { box-shadow: none; border: 0; padding-left: .5rem; animation: none; }
    }
    @media (max-width: 575.98px) {
      .brand-name { font-size: .95rem; }
      .brand-tag { display: none; }
      .navbar-brand img { width: 36px; height: 36px; }
    }

    .site-footer { background: radial-gradient(1000px 400px at 10% 0%, rgba(14,94,72,.45), transparent 60%), var(--rt-ink); color: rgba(255,255,255,.62); margin-top: 7rem; padding-bottom: 1.5rem; }
    .footer-cta { position: relative; top: -3.5rem; margin-bottom: -3.5rem; border-radius: 24px; padding: 2.25rem 2.5rem; color: #fff; display: flex; justify-content: space-between; align-items: center; gap: 1.5rem; flex-wrap: wrap;
      background: radial-gradient(600px 200px at 90% 0%, rgba(226,112,42,.45), transparent 70%), linear-gradient(120deg, #0a4636, #0e5e48 60%, #127a5c); box-shadow: var(--rt-shadow-lg); }
    .footer-cta h2 { font-size: clamp(1.5rem, 1.1rem + 1.2vw, 2.1rem); color: #fff; }
    .cta-eyebrow { color: #ffd2b0; }
    .site-footer h6 { color: #fff; font-weight: 700; font-size: .78rem; text-transform: uppercase; letter-spacing: .12em; margin-bottom: 1rem; }
    .footer-links li { margin-bottom: .55rem; }
    .footer-links a, .footer-contact a, .footer-bottom a { color: rgba(255,255,255,.65); text-decoration: none; font-size: .9rem; transition: color .15s; }
    .footer-links a:hover, .footer-contact a:hover, .footer-bottom a:hover { color: #fff; }
    .footer-contact li { display: flex; gap: .7rem; margin-bottom: .7rem; font-size: .9rem; }
    .footer-contact i { color: var(--rt-accent); }
    .social { width: 38px; height: 38px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: #fff; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); transition: background .2s, transform .2s; }
    .social:hover { background: var(--rt-accent); transform: translateY(-2px); color: #fff; }
    .emergency-chip { font-size: .78rem; color: #fff; text-decoration: none; padding: .35rem .7rem; border-radius: 999px; background: rgba(220,53,69,.18); border: 1px solid rgba(220,53,69,.35); display: inline-flex; gap: .4rem; align-items: center; }
    .emergency-chip i { color: #ff8a95; }
    .footer-bottom { border-top: 1px solid rgba(255,255,255,.1); margin-top: 2.5rem; padding-top: 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .75rem; font-size: .85rem; }
    @media (max-width: 575.98px) { .footer-cta { padding: 1.75rem 1.5rem; } }`
})
export class PublicLayout {
  protected auth = inject(AuthService);
  protected i18n = inject(I18nService);
  protected site = inject(SiteService);
  protected menuOpen = signal(false);
  protected open = signal('');
  protected scrolled = signal(false);
  protected year = new Date().getFullYear();
  protected emergency = apiResource<EmergencyContactDto[]>(() => apiUrl('/api/tourism/emergency-contacts'), { defaultValue: [] });

  @HostListener('window:scroll')
  onScroll() {
    this.scrolled.set(window.scrollY > 24);
  }

  /** Desktop: open dropdowns on hover. */
  hover(name: string) {
    if (window.matchMedia('(min-width: 992px)').matches) this.open.set(name);
  }

  initials(name: string) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  }

  toggle(name: string) {
    this.open.set(this.open() === name ? '' : name);
  }

  closeOnLink(e: Event) {
    if ((e.target as HTMLElement).closest('a[href], button.dropdown-item')) {
      this.menuOpen.set(false);
      this.open.set('');
    }
  }
}
