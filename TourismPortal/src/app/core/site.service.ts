import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { apiUrl, mediaUrl } from './api.service';
import { visitorId } from './interceptors';
import { SettingDto } from './models';

/** Public site settings, SEO meta tags and page-view tracking. */
@Injectable({ providedIn: 'root' })
export class SiteService {
  private http = inject(HttpClient);
  private title = inject(Title);
  private meta = inject(Meta);
  private router = inject(Router);

  private settings = signal<Record<string, string>>({});
  readonly siteName = computed(() => this.settings()['Site.Name'] || 'Visit Karnali');
  /** Uploaded site logo (Settings → General → Logo), falling back to the bundled default. */
  readonly logo = computed(() => {
    const v = this.settings()['Site.Logo'];
    return v ? mediaUrl(v) : 'assets/logo.svg';
  });

  constructor() {
    // Keep the browser tab icon in sync with the configured logo
    effect(() => {
      const href = this.logo();
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
      if (href.endsWith('.svg')) link.type = 'image/svg+xml'; else link.removeAttribute('type');
      link.href = href;
    });
  }

  /** Applies saved setting values locally so the UI (logo, name…) updates without a page reload. */
  patch(values: Record<string, string | null>) {
    this.settings.update(s => {
      const next = { ...s };
      for (const [k, v] of Object.entries(values)) next[k] = v ?? '';
      return next;
    });
  }

  init() {
    this.http.get<SettingDto[]>(apiUrl('/api/settings/public')).subscribe({
      next: list => {
        this.settings.set(Object.fromEntries(list.map(s => [s.key, s.value ?? ''])));
        const desc = this.get('Seo.MetaDescription');
        if (desc) this.meta.updateTag({ name: 'description', content: desc });
        const kw = this.get('Seo.Keywords');
        if (kw) this.meta.updateTag({ name: 'keywords', content: kw });
      },
      error: () => {}
    });

    // Visitor statistics: one beacon per public page view
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(e => {
      const url = (e as NavigationEnd).urlAfterRedirects;
      if (url.startsWith('/admin') || url.startsWith('/owner')) return;
      // Detail pages are tracked by the API itself; track other pages here
      if (/^\/(destinations|homestays)\/[^/?]+/.test(url)) return;
      const pageType = url === '/' ? 'home' : url.split(/[/?]/)[1];
      this.http.post(apiUrl('/api/analytics/track'), {
        path: url.slice(0, 500), pageType, visitorId: visitorId(), referrer: document.referrer?.slice(0, 500) || null
      }).subscribe({ error: () => {} });
    });
  }

  get(key: string): string {
    return this.settings()[key] ?? '';
  }

  /** Sets document title and SEO/OpenGraph meta tags. */
  setPage(title: string, description?: string | null, image?: string | null) {
    const full = title ? `${title} | ${this.siteName()}` : this.siteName();
    this.title.setTitle(full);
    this.meta.updateTag({ property: 'og:title', content: full });
    if (description) {
      const d = description.replace(/<[^>]+>/g, '').slice(0, 300);
      this.meta.updateTag({ name: 'description', content: d });
      this.meta.updateTag({ property: 'og:description', content: d });
    }
    if (image) this.meta.updateTag({ property: 'og:image', content: new URL(image, location.origin).href });
    this.meta.updateTag({ property: 'og:url', content: location.href });
  }
}
