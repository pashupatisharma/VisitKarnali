import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { BilingualPipe, I18nService, TranslatePipe } from '../../core/i18n';
import { problemMessage } from '../../core/interceptors';
import {
  DestinationDetail, DestinationListItem, EmergencyContactDto, EventDetail, EventListItem, LocalProductDto, MapMarker, Paged,
  PackageDto, TransportDto
} from '../../core/models';
import { SiteService } from '../../core/site.service';
import { ToastService } from '../../core/toast.service';
import { MapComponent, MapPoint } from '../../shared/map.component';
import { PageHeaderComponent } from '../../shared/page-header';
import { HumanizePipe, MediaPipe, NprPipe, VideoEmbedPipe } from '../../shared/pipes';
import { EmptyStateComponent, PagerComponent, SpinnerComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });
const CATEGORIES = ['Religious', 'Historical', 'Cultural', 'Archaeological', 'Natural', 'Adventure', 'Recreational', 'Other'];

// =====================================================================================
// Destination list (also Religious Sites / Historical Sites via route data)
// =====================================================================================
@Component({
  selector: 'app-destination-list',
  imports: [RouterLink, TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, PagerComponent, SpinnerComponent, EmptyStateComponent, MapComponent],
  template: `
    <app-page-header [title]="(titleKey() ?? 'nav.destinations') | t" />
    <div class="container">
      <div class="row g-2 mb-4 align-items-center">
        <div class="col-md-5">
          <div class="input-group">
            <span class="input-group-text"><i class="bi bi-search"></i></span>
            <input class="form-control" [placeholder]="'common.search' | t" [value]="search()" (input)="onSearch($any($event.target).value)" aria-label="Search destinations">
          </div>
        </div>
        @if (!category()) {
          <div class="col-md-3">
            <select class="form-select" (change)="cat.set($any($event.target).value); page.set(1)" aria-label="Category">
              <option value="">{{ 'common.all' | t }} {{ 'common.category' | t }}</option>
              @for (c of categories; track c) { <option [value]="c" [selected]="cat() === c">{{ c }}</option> }
            </select>
          </div>
        }
        <div class="col-md-2">
          <select class="form-select" (change)="sort.set($any($event.target).value)" aria-label="Sort">
            <option value="">Featured</option><option value="popular">Most popular</option><option value="newest">Newest</option><option value="name">Name</option>
          </select>
        </div>
        <div class="col-md-2 text-md-end">
          <div class="btn-group">
            <button class="btn btn-outline-primary" [class.active]="view() === 'grid'" (click)="view.set('grid')" aria-label="Grid view"><i class="bi bi-grid"></i></button>
            <button class="btn btn-outline-primary" [class.active]="view() === 'map'" (click)="view.set('map')" aria-label="Map view"><i class="bi bi-map"></i></button>
          </div>
        </div>
      </div>

      @if (list.isLoading()) { <app-spinner /> }
      @if (view() === 'map') {
        <app-map [points]="points()" height="560px" />
      } @else {
        <div class="row g-4">
          @for (d of list.value().items; track d.id) {
            <div class="col-sm-6 col-lg-4">
              <div class="card card-tile">
                <img [src]="d.coverImage | media" class="card-img-top" [alt]="d.nameEnglish" loading="lazy">
                <div class="card-body">
                  <div class="d-flex justify-content-between">
                    <span class="badge text-bg-light">{{ d.category }}</span>
                    <small class="text-body-secondary"><i class="bi bi-eye"></i> {{ d.viewCount }}</small>
                  </div>
                  <h2 class="h5 mt-2">{{ d.nameEnglish | bi: d.nameNepali }}</h2>
                  <p class="small text-body-secondary">{{ d.shortDescription }}</p>
                  @if (d.address) { <p class="small mb-0"><i class="bi bi-geo-alt text-accent"></i> {{ d.address }}</p> }
                  <a [routerLink]="['/destinations', d.slug]" class="stretched-link"></a>
                </div>
              </div>
            </div>
          } @empty { @if (!list.isLoading()) { <app-empty /> } }
        </div>
        <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />
      }
    </div>`
})
export class DestinationListPage {
  category = input<string>();
  titleKey = input<string>();
  categories = CATEGORIES;
  cat = signal('');
  search = signal('');
  sort = signal('');
  page = signal(1);
  view = signal<'grid' | 'map'>('grid');
  private timer?: ReturnType<typeof setTimeout>;
  private i18n = inject(I18nService);

  list = apiResource<Paged<DestinationListItem>>(() => apiUrl('/api/tourism/destination' + toQuery({
    category: this.category() || this.cat(), search: this.search(), sort: this.sort(), page: this.page(),
    pageSize: this.view() === 'map' ? 100 : 12
  })), { defaultValue: empty() });

  points = computed<MapPoint[]>(() => this.list.value().items.filter(d => d.latitude && d.longitude).map(d => ({
    lat: d.latitude!, lng: d.longitude!, title: this.i18n.pick(d.nameEnglish, d.nameNepali), type: 'destination',
    link: '/destinations/' + d.slug, image: d.coverImage, subtitle: d.category
  })));

  constructor() {
    const site = inject(SiteService);
    effect(() => site.setPage(this.i18n.t(this.titleKey() ?? 'nav.destinations')));
  }

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }
}

// =====================================================================================
// Destination detail (Chapter 7 – Destination Detail Page)
// =====================================================================================
@Component({
  selector: 'app-destination-detail',
  imports: [RouterLink, DatePipe, TranslatePipe, BilingualPipe, MediaPipe, VideoEmbedPipe, SpinnerComponent, MapComponent],
  template: `
    @if (dest.isLoading() && !dest.value()) { <app-spinner /> }
    @if (dest.error()) {
      <div class="container py-5 text-center"><h1 class="h3">Destination not found</h1><a routerLink="/destinations">{{ 'common.back' | t }}</a></div>
    }
    @if (dest.value(); as d) {
      <section class="dest-hero text-white d-flex align-items-end" [style.background-image]="'linear-gradient(transparent 30%, rgba(0,0,0,.75)), url(' + (d.coverImage | media) + ')'">
        <div class="container pb-4">
          <span class="badge text-bg-warning">{{ d.category }}</span>
          <h1 class="display-6 fw-bold mt-2 mb-1">{{ d.nameEnglish | bi: d.nameNepali }}</h1>
          @if (d.address) { <p class="mb-0"><i class="bi bi-geo-alt"></i> {{ d.address }}</p> }
        </div>
      </section>
      <div class="container py-4">
        <div class="row g-4">
          <div class="col-lg-8">
            @if (d.shortDescription) { <p class="lead">{{ d.shortDescription }}</p> }
            <div class="rich-text mb-4" [innerHTML]="d.description | bi: d.descriptionNepali"></div>
            @if (d.history) { <h2 class="h4 section-title">{{ 'dest.history' | t }}</h2><div class="rich-text mb-4" [innerHTML]="d.history"></div> }
            @if (d.religiousImportance) { <h2 class="h4 section-title">{{ 'dest.religious' | t }}</h2><div class="rich-text mb-4" [innerHTML]="d.religiousImportance"></div> }
            @if (d.culturalSignificance) { <h2 class="h4 section-title">{{ 'dest.cultural' | t }}</h2><div class="rich-text mb-4" [innerHTML]="d.culturalSignificance"></div> }

            @if (d.photos.length) {
              <h2 class="h4 section-title">{{ 'common.photos' | t }}</h2>
              <div class="row g-2 mb-4">
                @for (p of d.photos; track p.id) {
                  <div class="col-6 col-md-4"><a [href]="p.filePath | media" target="_blank" rel="noopener"><img [src]="(p.thumbnailPath || p.filePath) | media" class="w-100 rounded photo" [alt]="p.caption ?? d.nameEnglish" loading="lazy"></a></div>
                }
              </div>
            }
            @if (d.videos.length) {
              <h2 class="h4 section-title">{{ 'common.videos' | t }}</h2>
              <div class="row g-3 mb-4">
                @for (v of d.videos; track v.id) {
                  <div class="col-md-6">
                    @if (v.videoUrl | videoEmbed; as src) { <div class="ratio ratio-16x9"><iframe [src]="src" [title]="v.caption ?? 'Video'" allowfullscreen loading="lazy"></iframe></div> }
                    @else if (v.filePath) { <video class="w-100 rounded" controls [src]="v.filePath | media"></video> }
                  </div>
                }
              </div>
            }
            @if (d.transportation) { <h2 class="h4 section-title">{{ 'dest.transport' | t }}</h2><div class="rich-text mb-4" [innerHTML]="d.transportation"></div> }
          </div>

          <aside class="col-lg-4">
            <div class="card admin-card p-3 mb-4">
              <h2 class="h6"><i class="bi bi-info-circle text-primary me-1"></i>Visitor information</h2>
              <ul class="list-unstyled small mb-2">
                @if (d.openingHours) { <li class="mb-1"><b>{{ 'dest.openingHours' | t }}:</b> {{ d.openingHours }}</li> }
                @if (d.entryFee) { <li class="mb-1"><b>{{ 'dest.entryFee' | t }}:</b> {{ d.entryFee }}</li> }
                @if (d.wardNo) { <li class="mb-1"><b>Ward:</b> {{ d.wardNo }}</li> }
              </ul>
              @if (d.contactDetails) { <div class="small rich-text" [innerHTML]="d.contactDetails"></div> }
              <div class="d-flex gap-2 mt-2 flex-wrap">
                <button class="btn btn-sm btn-outline-primary" (click)="share(d)"><i class="bi bi-share"></i> {{ 'common.share' | t }}</button>
                <a class="btn btn-sm btn-outline-secondary" target="_blank" rel="noopener" [href]="'https://www.facebook.com/sharer/sharer.php?u=' + encode(d.shareUrl)"><i class="bi bi-facebook"></i></a>
                @if (d.latitude) {
                  <a class="btn btn-sm btn-primary" target="_blank" rel="noopener" [href]="'https://www.google.com/maps/dir/?api=1&destination=' + d.latitude + ',' + d.longitude"><i class="bi bi-sign-turn-right"></i> {{ 'common.directions' | t }}</a>
                }
              </div>
            </div>
            @if (d.latitude && d.longitude) {
              <div class="mb-4"><app-map [points]="mapPoints()" height="300px" /></div>
            }
            @if (d.upcomingEvents.length) {
              <div class="card admin-card p-3 mb-4">
                <h2 class="h6">{{ 'home.upcomingEvents' | t }}</h2>
                @for (e of d.upcomingEvents; track e.id) {
                  <a [routerLink]="['/events', e.slug]" class="d-block small mb-1"><i class="bi bi-calendar-event"></i> {{ e.startDate | date: 'mediumDate' }} – {{ e.eventName | bi: e.eventNameNepali }}</a>
                }
              </div>
            }
            @if (d.nearbyAttractions.length) {
              <div class="card admin-card p-3 mb-4">
                <h2 class="h6">{{ 'dest.nearbyAttractions' | t }}</h2>
                @for (n of d.nearbyAttractions; track n.id) {
                  <a [routerLink]="['/destinations', n.slug]" class="d-flex gap-2 align-items-center mb-2 text-decoration-none">
                    <img [src]="n.image | media" width="56" height="42" class="rounded object-fit-cover" alt="">
                    <span class="small"><b>{{ n.name }}</b><br><span class="text-body-secondary">{{ n.distanceKm }} km</span></span>
                  </a>
                }
              </div>
            }
            @if (d.nearbyHomestays.length) {
              <div class="card admin-card p-3">
                <h2 class="h6">{{ 'dest.nearbyHomestays' | t }}</h2>
                @for (n of d.nearbyHomestays; track n.id) {
                  <a [routerLink]="['/homestays', n.slug]" class="d-flex gap-2 align-items-center mb-2 text-decoration-none">
                    <img [src]="n.image | media" width="56" height="42" class="rounded object-fit-cover" alt="">
                    <span class="small"><b>{{ n.name }}</b><br><span class="text-body-secondary">{{ n.distanceKm }} km</span></span>
                  </a>
                }
              </div>
            }
          </aside>
        </div>
      </div>
    }`,
  styles: `
    .dest-hero { min-height: 380px; background-size: cover; background-position: center; background-color: #1f2937; }
    .photo { height: 150px; object-fit: cover; }`
})
export class DestinationDetailPage {
  slug = input.required<string>();
  private site = inject(SiteService);
  private toast = inject(ToastService);
  dest = apiResource<DestinationDetail>(() => apiUrl('/api/tourism/detail/' + encodeURIComponent(this.slug())));

  mapPoints = computed<MapPoint[]>(() => {
    const d = this.dest.value();
    if (!d?.latitude) return [];
    return [
      { lat: d.latitude, lng: d.longitude!, title: d.nameEnglish, type: 'destination' },
      ...d.nearbyHomestays.map(h => ({ lat: h.latitude, lng: h.longitude, title: h.name, type: 'homestay', link: '/homestays/' + h.slug, subtitle: h.distanceKm + ' km' })),
      ...d.nearbyAttractions.map(a => ({ lat: a.latitude, lng: a.longitude, title: a.name, type: 'destination', link: '/destinations/' + a.slug, subtitle: a.distanceKm + ' km' }))
    ];
  });

  constructor() {
    effect(() => {
      const d = this.dest.value();
      if (d) this.site.setPage(d.metaTitle || d.nameEnglish, d.metaDescription || d.shortDescription || d.description, d.coverImage);
    });
  }

  encode(s: string) { return encodeURIComponent(s); }

  async share(d: DestinationDetail) {
    const url = d.shareUrl || location.href;
    if (navigator.share) {
      try { await navigator.share({ title: d.nameEnglish, url }); } catch { /* cancelled */ }
    } else {
      await navigator.clipboard.writeText(url);
      this.toast.success('Link copied to clipboard');
    }
  }
}

// =====================================================================================
// Tour packages
// =====================================================================================
@Component({
  selector: 'app-packages',
  imports: [RouterLink, TranslatePipe, BilingualPipe, MediaPipe, NprPipe, PageHeaderComponent, PagerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'nav.packages' | t" />
    <div class="container">
      <div class="row g-4">
        @for (p of packages.value().items; track p.id) {
          <div class="col-md-6">
            <div class="card admin-card h-100 overflow-hidden">
              <div class="row g-0 h-100">
                <div class="col-sm-5"><img [src]="p.coverImage | media" class="w-100 h-100 object-fit-cover pkg-img" [alt]="p.titleEnglish"></div>
                <div class="col-sm-7">
                  <div class="card-body">
                    <h2 class="h5">{{ p.titleEnglish | bi: p.titleNepali }}</h2>
                    <p class="small mb-2"><i class="bi bi-clock"></i> {{ p.durationDays }} day(s)
                      @if (p.price) { · <b class="text-primary">{{ p.price | npr }}</b> }</p>
                    <div class="small rich-text text-body-secondary" [innerHTML]="p.description | bi: p.descriptionNepali"></div>
                    <button class="btn btn-sm btn-link px-0" (click)="expanded.set(expanded() === p.id ? null : p.id)">
                      {{ expanded() === p.id ? 'Hide itinerary' : 'Itinerary & inclusions' }}
                    </button>
                    @if (expanded() === p.id) {
                      @if (p.itinerary) { <h3 class="h6 mt-2">Itinerary</h3><div class="small rich-text" [innerHTML]="p.itinerary"></div> }
                      @if (p.inclusions) { <h3 class="h6 mt-2">Includes</h3><div class="small rich-text" [innerHTML]="p.inclusions"></div> }
                      @if (p.exclusions) { <h3 class="h6 mt-2">Excludes</h3><div class="small rich-text" [innerHTML]="p.exclusions"></div> }
                      @if (p.contactInfo) { <p class="small mt-2"><i class="bi bi-telephone"></i> {{ p.contactInfo }}</p> }
                    }
                    <a routerLink="/contact" class="btn btn-sm btn-accent mt-2">{{ 'hs.sendInquiry' | t }}</a>
                  </div>
                </div>
              </div>
            </div>
          </div>
        } @empty { <app-empty /> }
      </div>
      <app-pager [page]="packages.value().page" [totalPages]="packages.value().totalPages" [totalCount]="packages.value().totalCount" (pageChange)="page.set($event)" />
    </div>`,
  styles: `.pkg-img { min-height: 200px; }`
})
export class PackagesPage {
  page = signal(1);
  expanded = signal<number | null>(null);
  packages = apiResource<Paged<PackageDto>>(() => apiUrl('/api/tourism/packages' + toQuery({ page: this.page() })), { defaultValue: empty() });
  constructor() { inject(SiteService).setPage('Tour Packages'); }
}

// =====================================================================================
// GIS map explorer
// =====================================================================================
@Component({
  selector: 'app-map-page',
  imports: [TranslatePipe, PageHeaderComponent, MapComponent],
  template: `
    <app-page-header [title]="'nav.map' | t" subtitle="Explore destinations, homestays and events on the map" />
    <div class="container">
      <div class="d-flex flex-wrap gap-3 mb-3 align-items-center">
        @for (t of types; track t.key) {
          <div class="form-check form-check-inline">
            <input class="form-check-input" type="checkbox" [id]="'t-' + t.key" [checked]="enabled().has(t.key)" (change)="toggle(t.key)">
            <label class="form-check-label" [for]="'t-' + t.key"><i class="bi" [class]="t.icon" [style.color]="t.color"></i> {{ t.label }}</label>
          </div>
        }
        <button class="btn btn-sm btn-outline-primary ms-auto" (click)="locate()"><i class="bi bi-crosshair"></i> Near me</button>
      </div>
      <app-map [points]="points()" height="620px" />
      <p class="small text-body-secondary mt-2">Map data © OpenStreetMap contributors. Click a marker for details and directions.</p>
    </div>`
})
export class MapPage {
  private i18n = inject(I18nService);
  private toast = inject(ToastService);
  types = [
    { key: 'destination', label: 'Destinations', icon: 'bi-geo-alt-fill', color: '#0f5132' },
    { key: 'homestay', label: 'Homestays', icon: 'bi-house-heart-fill', color: '#b45309' },
    { key: 'event', label: 'Events', icon: 'bi-calendar-event-fill', color: '#6f42c1' },
  ];
  enabled = signal(new Set(['destination', 'homestay', 'event']));
  me = signal<MapPoint | null>(null);
  markers = apiResource<MapMarker[]>(() => apiUrl('/api/gis/markers'), { defaultValue: [] });
  points = computed<MapPoint[]>(() => {
    const list: MapPoint[] = this.markers.value().filter(m => this.enabled().has(m.type)).map(m => ({
      lat: m.latitude, lng: m.longitude, title: this.i18n.pick(m.name, m.nameNepali), type: m.type, image: m.image,
      subtitle: m.type === 'homestay' && m.extra ? `From NPR ${(+m.extra).toLocaleString()}/night` : m.category,
      link: `/${m.type === 'destination' ? 'destinations' : m.type === 'homestay' ? 'homestays' : 'events'}/${m.slug ?? m.id}`
    }));
    const me = this.me();
    return me ? [...list, me] : list;
  });

  constructor() { inject(SiteService).setPage('Tourism Map'); }

  toggle(key: string) {
    const s = new Set(this.enabled());
    if (s.has(key)) s.delete(key); else s.add(key);
    this.enabled.set(s);
  }

  locate() {
    if (!navigator.geolocation) { this.toast.warning('Location is not available in this browser.'); return; }
    navigator.geolocation.getCurrentPosition(
      pos => this.me.set({ lat: pos.coords.latitude, lng: pos.coords.longitude, title: 'You are here', type: 'self' }),
      () => this.toast.warning('Could not get your location.'));
  }
}

// =====================================================================================
// Travel information: transport, emergency contacts, cuisine & handicrafts
// =====================================================================================
@Component({
  selector: 'app-travel-info',
  imports: [TranslatePipe, BilingualPipe, MediaPipe, HumanizePipe, PageHeaderComponent],
  template: `
    <app-page-header [title]="'nav.travelInfo' | t" />
    <div class="container">
      <div class="row g-4">
        <div class="col-lg-7">
          <h2 class="h4 section-title"><i class="bi bi-bus-front me-2"></i>{{ 'dest.transport' | t }}</h2>
          @for (t of transport.value(); track t.id) {
            <div class="card admin-card p-3 mb-3">
              <div class="d-flex justify-content-between"><h3 class="h6 mb-1">{{ t.title }}</h3><span class="badge text-bg-light">{{ t.mode | humanize }}</span></div>
              @if (t.route) { <p class="small mb-1"><i class="bi bi-signpost-split"></i> {{ t.route }}</p> }
              @if (t.description) { <div class="small rich-text" [innerHTML]="t.description"></div> }
              <div class="small text-body-secondary">
                @if (t.schedule) { <span class="me-3"><i class="bi bi-clock"></i> {{ t.schedule }}</span> }
                @if (t.fare) { <span class="me-3"><i class="bi bi-cash"></i> {{ t.fare }}</span> }
                @if (t.contactNo) { <span><i class="bi bi-telephone"></i> {{ t.contactNo }}</span> }
              </div>
            </div>
          } @empty { <p class="text-body-secondary">Transport information will be published soon.</p> }
        </div>
        <div class="col-lg-5">
          <h2 class="h4 section-title"><i class="bi bi-telephone-plus me-2 text-danger"></i>{{ 'footer.emergency' | t }}</h2>
          <ul class="list-group shadow-sm mb-4">
            @for (e of emergency.value(); track e.id) {
              <li class="list-group-item d-flex justify-content-between align-items-center">
                <span><b>{{ e.name | bi: e.nameNepali }}</b><br><small class="text-body-secondary">{{ e.category | humanize }}{{ e.address ? ' · ' + e.address : '' }}</small></span>
                <a class="btn btn-sm btn-danger" [href]="'tel:' + e.phone"><i class="bi bi-telephone-fill"></i> {{ e.phone }}</a>
              </li>
            }
          </ul>
        </div>
      </div>

      <h2 class="h4 section-title mt-4" id="cuisine">{{ 'home.localCuisine' | t }}</h2>
      <div class="row g-4">
        @for (p of products.value(); track p.id) {
          <div class="col-sm-6 col-lg-3">
            <div class="card card-tile">
              <img [src]="p.image | media" class="card-img-top" [alt]="p.nameEnglish" loading="lazy">
              <div class="card-body">
                <span class="badge" [class.text-bg-warning]="p.type === 'Cuisine'" [class.text-bg-info]="p.type === 'Handicraft'">{{ p.type }}</span>
                <h3 class="h6 mt-2">{{ p.nameEnglish | bi: p.nameNepali }}</h3>
                <div class="small text-body-secondary rich-text" [innerHTML]="p.description | bi: p.descriptionNepali"></div>
                @if (p.whereToFind) { <p class="small mb-0 mt-1"><i class="bi bi-shop"></i> {{ p.whereToFind }}</p> }
              </div>
            </div>
          </div>
        }
      </div>
    </div>`
})
export class TravelInfoPage {
  transport = apiResource<TransportDto[]>(() => apiUrl('/api/tourism/transport'), { defaultValue: [] });
  emergency = apiResource<EmergencyContactDto[]>(() => apiUrl('/api/tourism/emergency-contacts'), { defaultValue: [] });
  products = apiResource<LocalProductDto[]>(() => apiUrl('/api/tourism/products'), { defaultValue: [] });
  constructor() { inject(SiteService).setPage('Travel Information'); }
}

// =====================================================================================
// Events & festivals
// =====================================================================================
@Component({
  selector: 'app-event-list',
  imports: [RouterLink, DatePipe, TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, PagerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="(titleKey() ?? 'nav.events') | t" />
    <div class="container">
      <div class="d-flex flex-wrap gap-2 mb-4 align-items-center">
        <div class="btn-group">
          @for (w of whens; track w.value) {
            <button class="btn btn-outline-primary" [class.active]="when() === w.value" (click)="when.set(w.value); page.set(1)">{{ w.label }}</button>
          }
        </div>
        <div class="btn-group ms-auto">
          <button class="btn btn-outline-secondary" [class.active]="view() === 'list'" (click)="view.set('list')"><i class="bi bi-list"></i> List</button>
          <button class="btn btn-outline-secondary" [class.active]="view() === 'calendar'" (click)="view.set('calendar')"><i class="bi bi-calendar3"></i> Calendar</button>
        </div>
      </div>

      @if (view() === 'calendar') {
        <div class="card admin-card p-3">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <button class="btn btn-sm btn-light" (click)="shiftMonth(-1)" aria-label="Previous month"><i class="bi bi-chevron-left"></i></button>
            <h2 class="h5 mb-0">{{ monthStart() | date: 'MMMM yyyy' }}</h2>
            <button class="btn btn-sm btn-light" (click)="shiftMonth(1)" aria-label="Next month"><i class="bi bi-chevron-right"></i></button>
          </div>
          <div class="cal-grid small">
            @for (d of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']; track d) { <div class="fw-semibold text-center text-body-secondary">{{ d }}</div> }
            @for (cell of calendarCells(); track $index) {
              <div class="cal-cell border rounded p-1" [class.bg-body-tertiary]="!cell.day">
                @if (cell.day) {
                  <div class="text-body-secondary">{{ cell.day }}</div>
                  @for (e of cell.events; track e.id) {
                    <a [routerLink]="['/events', e.slug]" class="d-block text-truncate badge text-bg-primary text-start mb-1">{{ e.eventName | bi: e.eventNameNepali }}</a>
                  }
                }
              </div>
            }
          </div>
        </div>
      } @else {
        <div class="row g-4">
          @for (e of events.value().items; track e.id) {
            <div class="col-md-6 col-lg-4">
              <div class="card card-tile">
                <img [src]="e.image | media" class="card-img-top" [alt]="e.eventName" loading="lazy">
                <div class="card-body">
                  <span class="badge text-bg-warning">{{ e.eventType }}</span>
                  <h2 class="h6 mt-2">{{ e.eventName | bi: e.eventNameNepali }}</h2>
                  <p class="small mb-1"><i class="bi bi-calendar3 text-accent"></i> {{ e.startDate | date: 'mediumDate' }}@if (e.endDate) { – {{ e.endDate | date: 'mediumDate' }} }</p>
                  @if (e.venue) { <p class="small mb-0"><i class="bi bi-geo-alt text-accent"></i> {{ e.venue }}</p> }
                  <a [routerLink]="['/events', e.slug]" class="stretched-link"></a>
                </div>
              </div>
            </div>
          } @empty { <app-empty /> }
        </div>
        <app-pager [page]="events.value().page" [totalPages]="events.value().totalPages" [totalCount]="events.value().totalCount" (pageChange)="page.set($event)" />
      }
    </div>`,
  styles: `
    .cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
    .cal-cell { min-height: 84px; overflow: hidden; }`
})
export class EventListPage {
  type = input<string>();
  titleKey = input<string>();
  whens = [{ value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }, { value: 'all', label: 'All' }];
  when = signal('upcoming');
  page = signal(1);
  view = signal<'list' | 'calendar'>('list');
  monthStart = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  private i18n = inject(I18nService);

  events = apiResource<Paged<EventListItem>>(() => apiUrl('/api/event' + toQuery({ type: this.type(), when: this.when(), page: this.page(), pageSize: 12 })), { defaultValue: empty() });
  calendar = apiResource<EventListItem[]>(() => this.view() === 'calendar'
    ? apiUrl('/api/event/calendar' + toQuery({ year: this.monthStart().getFullYear(), month: this.monthStart().getMonth() + 1 }))
    : undefined, { defaultValue: [] });

  calendarCells = computed(() => {
    const start = this.monthStart();
    const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const cells: { day: number | null; events: EventListItem[] }[] = Array.from({ length: start.getDay() }, () => ({ day: null, events: [] }));
    const list = this.calendar.value().filter(e => !this.type() || e.eventType === this.type());
    for (let d = 1; d <= days; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), d);
      cells.push({
        day: d,
        events: list.filter(e => {
          const s = new Date(e.startDate); s.setHours(0, 0, 0, 0);
          const en = new Date(e.endDate ?? e.startDate); en.setHours(0, 0, 0, 0);
          return date >= s && date <= en;
        })
      });
    }
    return cells;
  });

  constructor() {
    const site = inject(SiteService);
    effect(() => site.setPage(this.i18n.t(this.titleKey() ?? 'nav.events')));
  }

  shiftMonth(delta: number) {
    const m = this.monthStart();
    this.monthStart.set(new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }
}

@Component({
  selector: 'app-event-detail',
  imports: [RouterLink, DatePipe, ReactiveFormsModule, TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, SpinnerComponent, MapComponent],
  template: `
    @if (event.isLoading() && !event.value()) { <app-spinner /> }
    @if (event.value(); as e) {
      <app-page-header [title]="e.eventName | bi: e.eventNameNepali" [parent]="{ label: ('nav.events' | t), link: '/events' }" />
      <div class="container">
        <div class="row g-4">
          <div class="col-lg-8">
            @if (e.image) { <img [src]="e.image | media" class="img-fluid rounded mb-4 w-100" [alt]="e.eventName"> }
            <div class="rich-text" [innerHTML]="e.description | bi: e.descriptionNepali"></div>
            @if (e.gallery.length) {
              <div class="row g-2 mt-3">
                @for (g of e.gallery; track g.id) { <div class="col-4"><img [src]="(g.thumbnailPath || g.filePath) | media" class="w-100 rounded object-fit-cover" style="height:120px" [alt]="g.caption ?? ''"></div> }
              </div>
            }
          </div>
          <aside class="col-lg-4">
            <div class="card admin-card p-3 mb-3">
              <span class="badge text-bg-warning align-self-start mb-2">{{ e.eventType }}</span>
              <p class="mb-1"><i class="bi bi-calendar3 text-accent me-1"></i>{{ e.startDate | date: 'fullDate' }}@if (e.endDate) { <br>to {{ e.endDate | date: 'fullDate' }} }</p>
              @if (e.venue) { <p class="mb-1"><i class="bi bi-geo-alt text-accent me-1"></i>{{ e.venue }}</p> }
              @if (e.destinationName) { <p class="mb-1"><i class="bi bi-pin-map text-accent me-1"></i><a [routerLink]="['/destinations', e.destinationId]">{{ e.destinationName }}</a></p> }
              @if (e.organizer) { <p class="mb-1"><i class="bi bi-people text-accent me-1"></i>{{ e.organizer }}</p> }
              @if (e.contactInfo) { <p class="mb-0"><i class="bi bi-telephone text-accent me-1"></i>{{ e.contactInfo }}</p> }
            </div>
            @if (e.latitude && e.longitude) {
              <app-map [points]="[{ lat: e.latitude, lng: e.longitude, title: e.eventName, type: 'event' }]" height="240px" />
            }
            @if (e.allowRegistration) {
              <div class="card admin-card p-3 mt-3">
                <h2 class="h6">Register for this event</h2>
                @if (e.maxParticipants) { <p class="small text-body-secondary">{{ e.registeredCount }} / {{ e.maxParticipants }} places taken</p> }
                @if (registered()) {
                  <div class="alert alert-success small mb-0">You are registered. See you there!</div>
                } @else {
                  <form [formGroup]="form" (ngSubmit)="register(e.id)">
                    <input class="form-control form-control-sm mb-2" formControlName="name" [placeholder]="'common.name' | t">
                    <input class="form-control form-control-sm mb-2" formControlName="phone" [placeholder]="'common.phone' | t">
                    <input class="form-control form-control-sm mb-2" formControlName="email" [placeholder]="'common.email' | t">
                    <input type="number" min="1" max="50" class="form-control form-control-sm mb-2" formControlName="numberOfPeople" placeholder="Number of people">
                    @if (error()) { <div class="text-danger small mb-2">{{ error() }}</div> }
                    <button class="btn btn-primary btn-sm w-100" [disabled]="form.invalid || busy()">Register</button>
                  </form>
                }
              </div>
            }
          </aside>
        </div>
      </div>
    }`
})
export class EventDetailPage {
  slug = input.required<string>();
  private api = inject(ApiService);
  private site = inject(SiteService);
  event = apiResource<EventDetail>(() => apiUrl('/api/event/' + encodeURIComponent(this.slug())));
  form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required], phone: ['', Validators.required], email: ['', Validators.email], numberOfPeople: [1, [Validators.min(1), Validators.max(50)]]
  });
  busy = signal(false);
  registered = signal(false);
  error = signal('');

  constructor() {
    effect(() => {
      const e = this.event.value();
      if (e) this.site.setPage(e.eventName, e.description, e.image);
    });
  }

  register(id: number) {
    this.busy.set(true);
    this.error.set('');
    this.api.post(`/api/event/${id}/register`, this.form.getRawValue()).subscribe({
      next: () => { this.registered.set(true); this.busy.set(false); this.event.reload(); },
      error: err => { this.error.set(problemMessage(err)); this.busy.set(false); }
    });
  }
}
