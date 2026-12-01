import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { BilingualPipe, I18nService, TranslatePipe } from '../../core/i18n';
import { problemMessage } from '../../core/interceptors';
import { BookingCreatedResponse, BookingDto, HomestayDetail, HomestayListItem, Paged, RoomAvailability } from '../../core/models';
import { SiteService } from '../../core/site.service';
import { ToastService } from '../../core/toast.service';
import { MapComponent, MapPoint } from '../../shared/map.component';
import { PageHeaderComponent } from '../../shared/page-header';
import { MediaPipe, NprPipe, VideoEmbedPipe } from '../../shared/pipes';
import { EmptyStateComponent, PagerComponent, SpinnerComponent, StarInputComponent, StarsComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());

// =====================================================================================
// Homestay list with filters (location, price range, rating, facilities, guests, dates)
// =====================================================================================
@Component({
  selector: 'app-homestay-list',
  imports: [RouterLink, ReactiveFormsModule, TranslatePipe, BilingualPipe, MediaPipe, NprPipe, PageHeaderComponent, PagerComponent, SpinnerComponent, EmptyStateComponent, StarsComponent, MapComponent],
  template: `
    <app-page-header [title]="'nav.homestays' | t" subtitle="Stay with local families and experience authentic village life" />
    <div class="container">
      <div class="row g-4">
        <aside class="col-lg-3">
          <form class="card admin-card p-3 sticky-lg-top filter-card" [formGroup]="filters" (ngSubmit)="apply()">
            <h2 class="h6"><i class="bi bi-funnel me-1"></i>Filter</h2>
            <label class="form-label small mb-1">{{ 'common.location' | t }}</label>
            <input class="form-control form-control-sm mb-2" formControlName="location" placeholder="Village, ward or name">
            <div class="row g-2">
              <div class="col-6"><label class="form-label small mb-1">{{ 'hs.checkIn' | t }}</label><input type="date" class="form-control form-control-sm" formControlName="checkIn" [min]="minDate"></div>
              <div class="col-6"><label class="form-label small mb-1">{{ 'hs.checkOut' | t }}</label><input type="date" class="form-control form-control-sm" formControlName="checkOut" [min]="filters.value.checkIn || minDate"></div>
            </div>
            <label class="form-label small mb-1 mt-2">{{ 'common.guests' | t }}</label>
            <input type="number" min="1" max="50" class="form-control form-control-sm mb-2" formControlName="guests">
            <label class="form-label small mb-1">{{ 'hs.priceRange' | t }} (NPR)</label>
            <div class="input-group input-group-sm mb-2">
              <input type="number" min="0" class="form-control" formControlName="minPrice" placeholder="Min">
              <input type="number" min="0" class="form-control" formControlName="maxPrice" placeholder="Max">
            </div>
            <label class="form-label small mb-1">{{ 'hs.minRating' | t }}</label>
            <select class="form-select form-select-sm mb-2" formControlName="minRating">
              <option value="">Any</option><option value="3">3+ ★</option><option value="4">4+ ★</option><option value="4.5">4.5+ ★</option>
            </select>
            <label class="form-label small mb-1">{{ 'common.facilities' | t }}</label>
            <div class="facility-list mb-2">
              @for (f of facilityOptions.value(); track f) {
                <div class="form-check small">
                  <input class="form-check-input" type="checkbox" [id]="'f-' + f" [checked]="selectedFacilities().has(f)" (change)="toggleFacility(f)">
                  <label class="form-check-label" [for]="'f-' + f">{{ f }}</label>
                </div>
              }
            </div>
            <button class="btn btn-primary btn-sm w-100">{{ 'common.search' | t }}</button>
            <button type="button" class="btn btn-link btn-sm w-100" (click)="reset()">Clear filters</button>
          </form>
        </aside>

        <div class="col-lg-9">
          <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
            <span class="text-body-secondary">{{ list.value().totalCount }} homestays</span>
            <div class="d-flex gap-2">
              <select class="form-select form-select-sm" (change)="sort.set($any($event.target).value)" aria-label="Sort">
                <option value="">Recommended</option><option value="rating">Top rated</option><option value="price">Price: low to high</option>
                <option value="price_desc">Price: high to low</option><option value="newest">Newest</option>
              </select>
              <div class="btn-group btn-group-sm">
                <button class="btn btn-outline-primary" [class.active]="view() === 'list'" (click)="view.set('list')" aria-label="List view"><i class="bi bi-list-ul"></i></button>
                <button class="btn btn-outline-primary" [class.active]="view() === 'map'" (click)="view.set('map')" aria-label="Map view"><i class="bi bi-map"></i></button>
              </div>
            </div>
          </div>

          @if (list.isLoading()) { <app-spinner /> }
          @if (view() === 'map') {
            <app-map [points]="points()" height="600px" />
          } @else {
            @for (h of list.value().items; track h.id) {
              <div class="card admin-card mb-3 overflow-hidden">
                <div class="row g-0">
                  <div class="col-md-4"><img [src]="h.coverImage | media" class="w-100 h-100 object-fit-cover hs-img" [alt]="h.propertyName" loading="lazy"></div>
                  <div class="col-md-8">
                    <div class="card-body h-100 d-flex flex-column">
                      <div class="d-flex justify-content-between gap-2">
                        <h2 class="h5 mb-1">{{ h.propertyName | bi: h.propertyNameNepali }}</h2>
                        @if (h.isFeatured) { <span class="badge text-bg-warning align-self-start">Featured</span> }
                      </div>
                      <app-stars [value]="h.averageRating" [count]="h.reviewCount" />
                      <p class="small text-body-secondary mb-2"><i class="bi bi-geo-alt"></i> {{ h.address }} · {{ 'hs.owner' | t }} {{ h.ownerName }}</p>
                      <div class="mb-2">
                        @for (f of h.facilities.slice(0, 6); track f) { <span class="badge text-bg-light me-1 mb-1">{{ f }}</span> }
                      </div>
                      <div class="mt-auto d-flex justify-content-between align-items-end">
                        <span class="small text-body-secondary">{{ h.roomCount }} rooms · up to {{ h.maxCapacity }} guests/room</span>
                        <div class="text-end">
                          @if (h.minPrice) { <div class="fw-bold text-primary">{{ h.minPrice | npr }} <small class="fw-normal text-body-secondary">/ {{ 'common.perNight' | t }}</small></div> }
                          <a [routerLink]="['/homestays', h.slug]" [queryParams]="dateParams()" class="btn btn-sm btn-accent mt-1">{{ 'common.viewDetails' | t }}</a>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            } @empty { @if (!list.isLoading()) { <app-empty message="No homestays match these filters." /> } }
            <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />
          }
        </div>
      </div>
    </div>`,
  styles: `
    .hs-img { min-height: 200px; max-height: 240px; }
    .filter-card { top: 90px; z-index: 1; }
    .facility-list { max-height: 180px; overflow: auto; }`
})
export class HomestayListPage {
  private fb = inject(FormBuilder);
  private i18n = inject(I18nService);
  minDate = today();
  filters = this.fb.nonNullable.group({ location: '', checkIn: '', checkOut: '', guests: '', minPrice: '', maxPrice: '', minRating: '' });
  applied = signal<Record<string, string>>({});
  selectedFacilities = signal(new Set<string>());
  sort = signal('');
  page = signal(1);
  view = signal<'list' | 'map'>('list');

  facilityOptions = apiResource<string[]>(() => apiUrl('/api/homestay/facilities'), { defaultValue: [] });
  list = apiResource<Paged<HomestayListItem>>(() => apiUrl('/api/homestay/list' + toQuery({
    ...this.applied(), facilities: [...this.selectedFacilities()].join(','), sort: this.sort(), page: this.page(),
    pageSize: this.view() === 'map' ? 100 : 10
  })), { defaultValue: empty() });

  points = computed<MapPoint[]>(() => this.list.value().items.filter(h => h.latitude).map(h => ({
    lat: h.latitude!, lng: h.longitude!, title: this.i18n.pick(h.propertyName, h.propertyNameNepali), type: 'homestay',
    link: '/homestays/' + h.slug, image: h.coverImage, subtitle: h.minPrice ? `From NPR ${h.minPrice.toLocaleString()}/night` : h.address
  })));
  dateParams = computed(() => {
    const a = this.applied();
    return a['checkIn'] && a['checkOut'] ? { checkIn: a['checkIn'], checkOut: a['checkOut'], guests: a['guests'] || null } : {};
  });

  constructor() { inject(SiteService).setPage('Homestays'); }

  apply() {
    const v = this.filters.getRawValue();
    if ((v.checkIn && !v.checkOut) || (!v.checkIn && v.checkOut)) { v.checkIn = v.checkOut = ''; }
    this.applied.set(v);
    this.page.set(1);
  }

  reset() {
    this.filters.reset();
    this.selectedFacilities.set(new Set());
    this.apply();
  }

  toggleFacility(f: string) {
    const s = new Set(this.selectedFacilities());
    if (s.has(f)) s.delete(f); else s.add(f);
    this.selectedFacilities.set(s);
    this.page.set(1);
  }
}

// =====================================================================================
// Homestay detail (Chapter 7 – Homestay Detail Page)
// =====================================================================================
@Component({
  selector: 'app-homestay-detail',
  imports: [RouterLink, DatePipe, ReactiveFormsModule, TranslatePipe, BilingualPipe, MediaPipe, NprPipe, VideoEmbedPipe, SpinnerComponent, StarsComponent, MapComponent],
  template: `
    @if (hs.isLoading() && !hs.value()) { <app-spinner /> }
    @if (hs.error()) { <div class="container py-5 text-center"><h1 class="h3">Homestay not found</h1><a routerLink="/homestays">{{ 'common.back' | t }}</a></div> }
    @if (hs.value(); as h) {
      <div class="container py-4">
        <nav aria-label="breadcrumb"><ol class="breadcrumb small">
          <li class="breadcrumb-item"><a routerLink="/">{{ 'nav.home' | t }}</a></li>
          <li class="breadcrumb-item"><a routerLink="/homestays">{{ 'nav.homestays' | t }}</a></li>
          <li class="breadcrumb-item active">{{ h.propertyName }}</li>
        </ol></nav>
        @if (h.status !== 'Approved') { <div class="alert alert-warning">Preview – this listing is <b>{{ h.status }}</b> and not visible to the public.</div> }
        <div class="d-flex justify-content-between flex-wrap gap-2 mb-3">
          <div>
            <h1 class="h2 mb-1">{{ h.propertyName | bi: h.propertyNameNepali }}</h1>
            <app-stars [value]="h.averageRating" [count]="h.reviewCount" />
            <span class="text-body-secondary small ms-2"><i class="bi bi-geo-alt"></i> {{ h.address }}@if (h.municipalityWard) { , Ward {{ h.municipalityWard }} }</span>
          </div>
          @if (h.minPrice) {
            <div class="text-end"><div class="small text-body-secondary">{{ 'common.from' | t }}</div><div class="fs-4 fw-bold text-primary">{{ h.minPrice | npr }}</div><small>{{ 'common.perNight' | t }}</small></div>
          }
        </div>

        <!-- Photo gallery -->
        <div class="row g-2 mb-4 gallery">
          <div class="col-md-8"><img [src]="(activePhoto() ?? h.coverImage) | media" class="w-100 rounded main-photo" [alt]="h.propertyName"></div>
          <div class="col-md-4 d-flex flex-md-column gap-2 thumbs">
            @for (p of h.photos.slice(0, 8); track p.id) {
              <img [src]="(p.thumbnailPath || p.filePath) | media" class="rounded cursor-pointer thumb" [alt]="p.caption ?? ''" (click)="activePhoto.set(p.filePath ?? null)">
            }
          </div>
        </div>

        <div class="row g-4">
          <div class="col-lg-8">
            <section class="mb-4">
              <h2 class="h5 section-title">{{ 'common.description' | t }}</h2>
              <p class="small text-body-secondary"><i class="bi bi-person-circle"></i> {{ 'hs.owner' | t }} <b>{{ h.ownerName }}</b></p>
              <div class="rich-text" [innerHTML]="h.description | bi: h.descriptionNepali"></div>
            </section>
            <section class="mb-4">
              <h2 class="h5 section-title">{{ 'common.facilities' | t }}</h2>
              <div class="row row-cols-2 row-cols-md-3 g-2">
                @for (f of h.facilities; track f) { <div class="col small"><i class="bi bi-check-circle-fill text-success me-1"></i>{{ f }}</div> }
              </div>
            </section>

            <!-- Rooms & pricing -->
            <section class="mb-4" id="rooms">
              <h2 class="h5 section-title">{{ 'hs.rooms' | t }}</h2>
              @for (r of h.rooms; track r.id) {
                <div class="card admin-card mb-2 p-3">
                  <div class="d-flex gap-3 flex-wrap">
                    @if (r.image) { <img [src]="r.image | media" width="120" height="84" class="rounded object-fit-cover" [alt]="r.roomName"> }
                    <div class="flex-grow-1 min-w-0">
                      <h3 class="h6 mb-1">{{ r.roomName }} <span class="badge text-bg-light">{{ r.roomType }}</span></h3>
                      <div class="small text-body-secondary"><i class="bi bi-people"></i> {{ 'common.capacity' | t }}: {{ r.capacity }}</div>
                      @if (r.facilities.length) { <div class="small">{{ r.facilities.join(' · ') }}</div> }
                      @if (r.description) { <div class="small text-body-secondary" [innerHTML]="r.description"></div> }
                    </div>
                    <div class="text-end">
                      <div class="fw-bold text-primary">{{ r.price | npr }}</div><small class="text-body-secondary">{{ 'common.perNight' | t }}</small>
                      @if (h.status === 'Approved' && r.status === 'Available') {
                        <a class="btn btn-sm btn-accent d-block mt-1" [routerLink]="['/homestays', h.slug, 'book']" [queryParams]="{ room: r.id, checkIn: checkIn(), checkOut: checkOut(), guests: guests() }">{{ 'hs.bookNow' | t }}</a>
                      }
                    </div>
                  </div>
                </div>
              } @empty { <p class="text-body-secondary">No rooms listed yet.</p> }
            </section>

            <!-- Availability calendar -->
            <section class="mb-4">
              <div class="d-flex justify-content-between align-items-center">
                <h2 class="h5 section-title">{{ 'hs.availability' | t }}</h2>
                <div class="btn-group btn-group-sm mb-4">
                  <button class="btn btn-light" (click)="shiftMonth(-1)" [disabled]="monthOffset() === 0" aria-label="Previous month"><i class="bi bi-chevron-left"></i></button>
                  <button class="btn btn-light" (click)="shiftMonth(1)" aria-label="Next month"><i class="bi bi-chevron-right"></i></button>
                </div>
              </div>
              @if (availability.value().length) {
                <div class="table-responsive">
                  <table class="table table-sm table-bordered small avail text-center bg-white">
                    <thead>
                      <tr><th class="text-start">Room</th>@for (d of calendarDays(); track d.iso) { <th [class.text-danger]="d.weekend">{{ d.label }}<br><span class="fw-normal">{{ d.dow }}</span></th> }</tr>
                    </thead>
                    <tbody>
                      @for (r of availability.value(); track r.roomId) {
                        <tr>
                          <th class="text-start text-nowrap">{{ r.roomName }}</th>
                          @for (d of calendarDays(); track d.iso) {
                            <td [class.booked]="isBooked(r, d.iso)" [title]="isBooked(r, d.iso) ? 'Booked' : 'Available'"></td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <small class="text-body-secondary"><span class="legend booked"></span> Booked &nbsp; <span class="legend"></span> Available</small>
              }
            </section>

            @if (h.houseRules) { <section class="mb-4"><h2 class="h5 section-title">{{ 'hs.houseRules' | t }}</h2><div class="rich-text" [innerHTML]="h.houseRules"></div></section> }

            @if (h.videos.length) {
              <section class="mb-4"><h2 class="h5 section-title">{{ 'common.videos' | t }}</h2>
                @for (v of h.videos; track v.id) {
                  @if (v.videoUrl | videoEmbed; as src) { <div class="ratio ratio-16x9 mb-2"><iframe [src]="src" [title]="v.caption ?? 'Video'" allowfullscreen loading="lazy"></iframe></div> }
                }
              </section>
            }

            <!-- Reviews -->
            <section class="mb-4">
              <h2 class="h5 section-title">{{ 'common.reviews' | t }} ({{ h.reviewCount }})</h2>
              @if (h.reviewCount) {
                <div class="row align-items-center mb-3">
                  <div class="col-sm-4 text-center"><div class="display-5 fw-bold">{{ h.averageRating.toFixed(1) }}</div><app-stars [value]="h.averageRating" /></div>
                  <div class="col-sm-8">
                    @for (star of [5, 4, 3, 2, 1]; track star) {
                      <div class="d-flex align-items-center gap-2 small">
                        <span style="width:24px">{{ star }}★</span>
                        <div class="progress flex-grow-1" style="height:8px"><div class="progress-bar bg-warning" [style.width.%]="pct(h, star)"></div></div>
                        <span style="width:24px">{{ h.ratingBreakdown[star] || 0 }}</span>
                      </div>
                    }
                  </div>
                </div>
              }
              @for (r of h.recentReviews; track r.id) {
                <div class="border-bottom py-3">
                  <div class="d-flex justify-content-between"><b>{{ r.reviewerName }}</b><small class="text-body-secondary">{{ r.createdAt | date: 'mediumDate' }}</small></div>
                  <app-stars [value]="r.rating" />
                  @if (r.title) { <div class="fw-semibold">{{ r.title }}</div> }
                  <p class="mb-1">{{ r.comment }}</p>
                  @if (r.ownerResponse) { <div class="small bg-body-tertiary rounded p-2"><b>Owner response:</b> {{ r.ownerResponse }}</div> }
                </div>
              } @empty { <p class="text-body-secondary">No reviews yet. Guests can review after completing their stay.</p> }
            </section>
          </div>

          <aside class="col-lg-4">
            <div class="card admin-card p-3 mb-3 sticky-lg-top" style="top: 90px">
              <h2 class="h6">{{ 'hs.bookNow' | t }}</h2>
              <div class="row g-2">
                <div class="col-6"><label class="form-label small mb-0">{{ 'hs.checkIn' | t }}</label><input type="date" class="form-control form-control-sm" [min]="minDate" [value]="checkIn()" (change)="checkIn.set($any($event.target).value)"></div>
                <div class="col-6"><label class="form-label small mb-0">{{ 'hs.checkOut' | t }}</label><input type="date" class="form-control form-control-sm" [min]="checkIn()" [value]="checkOut()" (change)="checkOut.set($any($event.target).value)"></div>
                <div class="col-12"><label class="form-label small mb-0">{{ 'common.guests' | t }}</label><input type="number" min="1" class="form-control form-control-sm" [value]="guests()" (change)="guests.set(+$any($event.target).value)"></div>
              </div>
              <a class="btn btn-accent w-100 mt-3" [routerLink]="['/homestays', h.slug, 'book']" [queryParams]="{ checkIn: checkIn(), checkOut: checkOut(), guests: guests() }"
                 [class.disabled]="h.status !== 'Approved'">{{ 'hs.bookNow' | t }}</a>
              <hr>
              <p class="small mb-1"><i class="bi bi-telephone me-1"></i>{{ h.contactNo }}</p>
              @if (h.email) { <p class="small mb-1"><i class="bi bi-envelope me-1"></i>{{ h.email }}</p> }
              <button class="btn btn-sm btn-outline-primary mt-2" (click)="showInquiry.set(!showInquiry())"><i class="bi bi-chat-dots"></i> {{ 'hs.sendInquiry' | t }}</button>
              @if (showInquiry()) {
                @if (inquirySent()) { <div class="alert alert-success small mt-2 mb-0">Inquiry sent. The owner will reply by e-mail.</div> }
                @else {
                  <form class="mt-2" [formGroup]="inquiry" (ngSubmit)="sendInquiry(h.id)">
                    <input class="form-control form-control-sm mb-2" formControlName="name" [placeholder]="'common.name' | t">
                    <input type="email" class="form-control form-control-sm mb-2" formControlName="email" [placeholder]="'common.email' | t">
                    <input class="form-control form-control-sm mb-2" formControlName="phone" [placeholder]="'common.phone' | t">
                    <textarea class="form-control form-control-sm mb-2" rows="3" formControlName="message" [placeholder]="'common.message' | t"></textarea>
                    <button class="btn btn-primary btn-sm" [disabled]="inquiry.invalid">{{ 'common.submit' | t }}</button>
                  </form>
                }
              }
            </div>
            @if (h.latitude && h.longitude) {
              <app-map [points]="[{ lat: h.latitude, lng: h.longitude, title: h.propertyName, type: 'homestay' }]" height="260px" />
              <a class="btn btn-sm btn-outline-secondary mt-2" target="_blank" rel="noopener" [href]="'https://www.google.com/maps/dir/?api=1&destination=' + h.latitude + ',' + h.longitude"><i class="bi bi-sign-turn-right"></i> {{ 'common.directions' | t }}</a>
            }
          </aside>
        </div>
      </div>
    }`,
  styles: `
    .main-photo { height: 420px; object-fit: cover; background: #e9ecef; }
    .thumb { width: 100%; height: 98px; object-fit: cover; }
    .thumbs { overflow: auto; max-height: 420px; }
    @media (max-width: 767.98px) { .main-photo { height: 240px; } .thumb { width: 90px; height: 64px; flex-shrink: 0; } }
    .avail td { min-width: 22px; padding: 0; height: 26px; background: #d1e7dd; }
    .avail td.booked { background: #f8d7da; }
    .avail th { font-size: .7rem; padding: 2px; }
    .legend { display: inline-block; width: 12px; height: 12px; background: #d1e7dd; border: 1px solid #ccc; vertical-align: middle; }
    .legend.booked { background: #f8d7da; }`
})
export class HomestayDetailPage {
  slug = input.required<string>();
  private api = inject(ApiService);
  private site = inject(SiteService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  minDate = today();
  checkIn = signal(today());
  checkOut = signal(addDays(today(), 1));
  guests = signal(2);
  monthOffset = signal(0);
  activePhoto = signal<string | null>(null);
  showInquiry = signal(false);
  inquirySent = signal(false);

  hs = apiResource<HomestayDetail>(() => apiUrl('/api/homestay/' + encodeURIComponent(this.slug())));
  private calendarStart = computed(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + this.monthOffset()); return d; });
  calendarDays = computed(() => {
    const start = this.calendarStart();
    const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), i + 1);
      return { iso: iso(d), label: i + 1, dow: 'SMTWTFS'[d.getDay()], weekend: d.getDay() === 6 };
    });
  });
  availability = apiResource<RoomAvailability[]>(() => {
    const h = this.hs.value();
    if (!h) return undefined;
    const days = this.calendarDays();
    return apiUrl(`/api/homestay/${h.id}/availability` + toQuery({ from: days[0].iso, to: addDays(days[days.length - 1].iso, 1) }));
  }, { defaultValue: [] });

  inquiry = inject(FormBuilder).nonNullable.group({
    name: [this.auth.user()?.fullName ?? '', Validators.required],
    email: [this.auth.user()?.email ?? '', [Validators.required, Validators.email]],
    phone: [''],
    message: ['', Validators.required]
  });

  constructor() {
    effect(() => {
      const h = this.hs.value();
      if (h) this.site.setPage(h.propertyName, h.description, h.coverImage);
    });
  }

  shiftMonth(delta: number) { this.monthOffset.update(m => Math.max(0, m + delta)); }

  isBooked(r: RoomAvailability, day: string): boolean {
    return r.status !== 'Available' || r.bookedRanges.some(b => (b.status === 'Confirmed' || b.status === 'CheckedIn') && day >= b.checkIn && day < b.checkOut);
  }

  pct(h: HomestayDetail, star: number) {
    return h.reviewCount ? ((h.ratingBreakdown[star] || 0) * 100) / h.reviewCount : 0;
  }

  sendInquiry(homestayId: number) {
    const v = this.inquiry.getRawValue();
    this.api.post('/api/inquiry', { ...v, subject: `Inquiry about ${this.hs.value()?.propertyName}`, homestayId }).subscribe({
      next: () => this.inquirySent.set(true),
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

// =====================================================================================
// Booking form
// =====================================================================================
@Component({
  selector: 'app-booking-form',
  imports: [RouterLink, ReactiveFormsModule, DatePipe, TranslatePipe, BilingualPipe, MediaPipe, NprPipe, PageHeaderComponent, SpinnerComponent],
  template: `
    <app-page-header [title]="'booking.title' | t" [parent]="hs.value() ? { label: hs.value()!.propertyName, link: '/homestays/' + slug() } : null" />
    <div class="container" style="max-width: 1000px">
      @if (hs.isLoading() && !hs.value()) { <app-spinner /> }
      @if (result(); as r) {
        <div class="card admin-card p-4 text-center">
          <i class="bi bi-check-circle-fill text-success display-4"></i>
          <h2 class="h4 mt-2">{{ 'booking.submitted' | t }}</h2>
          <p class="text-body-secondary">The homestay owner will review your request and you will be notified{{ r.booking.email ? ' by e-mail' : '' }}.</p>
          <div class="row justify-content-center g-3 my-2">
            <div class="col-sm-5"><div class="border rounded p-3"><small class="text-body-secondary">{{ 'booking.number' | t }}</small><div class="fs-5 fw-bold">{{ r.booking.bookingNumber }}</div></div></div>
            <div class="col-sm-5"><div class="border rounded p-3 border-warning"><small class="text-body-secondary">{{ 'booking.accessCode' | t }}</small><div class="fs-5 fw-bold font-monospace">{{ r.accessCode }}</div></div></div>
          </div>
          <p class="small text-danger"><i class="bi bi-exclamation-triangle"></i> Save your access code – you need it to check status, cancel or review this booking.</p>
          <p>{{ r.booking.roomName }} · {{ r.booking.checkIn | date: 'mediumDate' }} → {{ r.booking.checkOut | date: 'mediumDate' }} · {{ r.booking.nights }} {{ 'common.nights' | t }} · <b>{{ r.booking.totalAmount | npr }}</b></p>
          <div class="d-flex gap-2 justify-content-center">
            <a class="btn btn-primary" routerLink="/booking-status" [queryParams]="{ number: r.booking.bookingNumber, code: r.accessCode }">{{ 'nav.bookingStatus' | t }}</a>
            <a class="btn btn-outline-primary" routerLink="/homestays">{{ 'nav.homestays' | t }}</a>
          </div>
        </div>
      } @else if (hs.value(); as h) {
        <div class="row g-4">
          <div class="col-lg-7">
            <form class="card admin-card p-4" [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <h2 class="h5 mb-3">Stay details</h2>
              <div class="row g-3">
                <div class="col-12">
                  <label class="form-label">Room *</label>
                  <select class="form-select" formControlName="roomId">
                    <option [ngValue]="null" disabled>Select a room</option>
                    @for (r of availableRooms(); track r.id) { <option [ngValue]="r.id">{{ r.roomName }} ({{ r.roomType }}, up to {{ r.capacity }}) – {{ r.price | npr }}/night</option> }
                  </select>
                </div>
                <div class="col-sm-4"><label class="form-label">{{ 'hs.checkIn' | t }} *</label><input type="date" class="form-control" formControlName="checkIn" [min]="minDate"></div>
                <div class="col-sm-4"><label class="form-label">{{ 'hs.checkOut' | t }} *</label><input type="date" class="form-control" formControlName="checkOut" [min]="form.value.checkIn || minDate"></div>
                <div class="col-sm-4"><label class="form-label">{{ 'common.guests' | t }} *</label><input type="number" min="1" class="form-control" formControlName="numberOfGuests" [max]="selectedRoom()?.capacity ?? 50"></div>
              </div>
              @if (roomBusy()) { <div class="alert alert-warning small mt-3 mb-0"><i class="bi bi-calendar-x"></i> This room is already booked for some of these dates. Please choose other dates or another room.</div> }
              <h2 class="h5 mt-4 mb-3">Guest details</h2>
              <div class="row g-3">
                <div class="col-sm-6"><label class="form-label">{{ 'booking.guestName' | t }} *</label><input class="form-control" formControlName="guestName"></div>
                <div class="col-sm-6"><label class="form-label">{{ 'common.phone' | t }} *</label><input class="form-control" formControlName="contact"></div>
                <div class="col-sm-6"><label class="form-label">{{ 'common.email' | t }}</label><input type="email" class="form-control" formControlName="email"><div class="form-text">Recommended – confirmation is sent by e-mail.</div></div>
                <div class="col-sm-6"><label class="form-label">{{ 'booking.nationality' | t }}</label><input class="form-control" formControlName="nationality"></div>
                <div class="col-12"><label class="form-label">{{ 'booking.special' | t }}</label><textarea rows="3" class="form-control" formControlName="specialRequest"></textarea></div>
              </div>
              @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
              <button class="btn btn-accent btn-lg mt-4" [disabled]="busy() || roomBusy()">
                @if (busy()) { <span class="spinner-border spinner-border-sm me-1"></span> } Request booking
              </button>
              <p class="small text-body-secondary mt-2 mb-0">No payment is taken now. The owner confirms availability first; payment is settled at the homestay. {{ site.get('Booking.CancellationPolicy') }}</p>
            </form>
          </div>
          <aside class="col-lg-5">
            <div class="card admin-card overflow-hidden sticky-lg-top" style="top: 90px">
              <img [src]="(selectedRoom()?.image || h.coverImage) | media" class="w-100 object-fit-cover" style="height: 180px" [alt]="h.propertyName">
              <div class="card-body">
                <h3 class="h6 mb-1">{{ h.propertyName | bi: h.propertyNameNepali }}</h3>
                <p class="small text-body-secondary"><i class="bi bi-geo-alt"></i> {{ h.address }}</p>
                @if (selectedRoom(); as r) {
                  <table class="table table-sm small mb-0">
                    <tr><td>{{ r.roomName }}</td><td class="text-end">{{ r.price | npr }} × {{ nights() }} {{ 'common.nights' | t }}</td></tr>
                    <tr class="fw-bold"><td>{{ 'common.total' | t }}</td><td class="text-end text-primary fs-5">{{ r.price * nights() | npr }}</td></tr>
                  </table>
                } @else { <p class="small text-body-secondary mb-0">Select a room to see the price.</p> }
              </div>
            </div>
          </aside>
        </div>
      }
    </div>`
})
export class BookingFormPage {
  slug = input.required<string>();
  room = input<string>();
  checkIn = input<string>();
  checkOut = input<string>();
  guests = input<string>();

  protected site = inject(SiteService);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  minDate = today();
  busy = signal(false);
  error = signal('');
  result = signal<BookingCreatedResponse | null>(null);

  hs = apiResource<HomestayDetail>(() => apiUrl('/api/homestay/' + encodeURIComponent(this.slug())));
  form = inject(FormBuilder).group({
    roomId: [null as number | null, Validators.required],
    checkIn: [today(), Validators.required],
    checkOut: [addDays(today(), 1), Validators.required],
    numberOfGuests: [1, [Validators.required, Validators.min(1)]],
    guestName: [this.auth.user()?.fullName ?? '', [Validators.required, Validators.maxLength(150)]],
    contact: [this.auth.user()?.phone ?? '', [Validators.required, Validators.maxLength(20)]],
    email: [this.auth.user()?.email ?? '', Validators.email],
    nationality: ['Nepali'],
    specialRequest: ['']
  });
  private formValue = signal(this.form.getRawValue());

  availableRooms = computed(() => this.hs.value()?.rooms.filter(r => r.status === 'Available') ?? []);
  selectedRoom = computed(() => this.availableRooms().find(r => r.id === this.formValue().roomId) ?? null);
  nights = computed(() => {
    const v = this.formValue();
    const n = (new Date(v.checkOut! + 'T00:00:00').getTime() - new Date(v.checkIn! + 'T00:00:00').getTime()) / 86400000;
    return n > 0 ? n : 0;
  });
  private availability = apiResource<RoomAvailability[]>(() => {
    const h = this.hs.value();
    const v = this.formValue();
    if (!h || !v.checkIn || !v.checkOut || v.checkOut <= v.checkIn) return undefined;
    return apiUrl(`/api/homestay/${h.id}/availability` + toQuery({ from: v.checkIn, to: v.checkOut }));
  }, { defaultValue: [] });
  roomBusy = computed(() => {
    const r = this.availability.value().find(a => a.roomId === this.formValue().roomId);
    return !!r && !r.isAvailableForRange;
  });

  constructor() {
    this.form.valueChanges.subscribe(() => this.formValue.set(this.form.getRawValue()));
    effect(() => {
      const patch: Record<string, unknown> = {};
      if (this.room()) patch['roomId'] = +this.room()!;
      if (this.checkIn() && this.checkIn()! >= today()) patch['checkIn'] = this.checkIn();
      if (this.checkOut()) patch['checkOut'] = this.checkOut();
      if (this.guests()) patch['numberOfGuests'] = +this.guests()!;
      this.form.patchValue(patch);
    });
    effect(() => {
      const rooms = this.availableRooms();
      if (rooms.length && !this.form.value.roomId) this.form.patchValue({ roomId: rooms[0].id });
    });
    this.site.setPage('Book a homestay');
  }

  submit() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Please complete all required fields.'); return; }
    const v = this.form.getRawValue();
    if (v.checkOut! <= v.checkIn!) { this.error.set('Check-out must be after check-in.'); return; }
    if (this.selectedRoom() && v.numberOfGuests! > this.selectedRoom()!.capacity) { this.error.set(`This room accommodates at most ${this.selectedRoom()!.capacity} guests.`); return; }
    this.busy.set(true);
    this.error.set('');
    this.api.post<BookingCreatedResponse>('/api/booking/create', v).subscribe({
      next: r => { this.result.set(r); this.busy.set(false); window.scrollTo({ top: 0 }); },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

// =====================================================================================
// Booking status: lookup, cancel, review
// =====================================================================================
@Component({
  selector: 'app-booking-status',
  imports: [RouterLink, ReactiveFormsModule, DatePipe, TranslatePipe, NprPipe, PageHeaderComponent, StatusBadgeComponent, StarInputComponent],
  template: `
    <app-page-header [title]="'nav.bookingStatus' | t" />
    <div class="container" style="max-width: 820px">
      <form class="card admin-card p-3 mb-4" [formGroup]="lookup" (ngSubmit)="find()">
        <div class="row g-2 align-items-end">
          <div class="col-sm-5"><label class="form-label small">{{ 'booking.number' | t }}</label><input class="form-control" formControlName="bookingNumber" placeholder="BK-..."></div>
          <div class="col-sm-4"><label class="form-label small">{{ 'booking.accessCode' | t }}</label><input class="form-control text-uppercase" formControlName="accessCode"></div>
          <div class="col-sm-3"><button class="btn btn-primary w-100" [disabled]="lookup.invalid || busy()">{{ 'booking.lookup' | t }}</button></div>
        </div>
        @if (error()) { <div class="text-danger small mt-2">{{ error() }}</div> }
        @if (auth.isLoggedIn()) { <div class="small mt-2">Signed in? See all your bookings in <a routerLink="/account">{{ 'nav.myAccount' | t }}</a>.</div> }
      </form>

      @if (booking(); as b) {
        <div class="card admin-card p-4">
          <div class="d-flex justify-content-between flex-wrap gap-2">
            <div><h2 class="h5 mb-0">{{ b.homestayName }}</h2><small class="text-body-secondary">{{ b.bookingNumber }} · booked {{ b.createdAt | date: 'medium' }}</small></div>
            <div><app-status [value]="b.bookingStatus" /> <app-status [value]="b.paymentStatus" /></div>
          </div>
          <dl class="row small mt-3 mb-0">
            <dt class="col-sm-4">Room</dt><dd class="col-sm-8">{{ b.roomName }} ({{ b.roomType }})</dd>
            <dt class="col-sm-4">Dates</dt><dd class="col-sm-8">{{ b.checkIn | date: 'mediumDate' }} → {{ b.checkOut | date: 'mediumDate' }} ({{ b.nights }} {{ 'common.nights' | t }})</dd>
            <dt class="col-sm-4">{{ 'common.guests' | t }}</dt><dd class="col-sm-8">{{ b.numberOfGuests }} – {{ b.guestName }}</dd>
            <dt class="col-sm-4">{{ 'common.total' | t }}</dt><dd class="col-sm-8 fw-bold">{{ b.totalAmount | npr }}</dd>
            @if (b.homestayContact) { <dt class="col-sm-4">Homestay contact</dt><dd class="col-sm-8">{{ b.homestayContact }}</dd> }
            @if (b.ownerRemarks) { <dt class="col-sm-4">Owner remarks</dt><dd class="col-sm-8">{{ b.ownerRemarks }}</dd> }
            @if (b.alternativeSuggestion) { <dt class="col-sm-4">Alternative suggested</dt><dd class="col-sm-8">{{ b.alternativeSuggestion }}</dd> }
            @if (b.cancellationReason) { <dt class="col-sm-4">Cancellation reason</dt><dd class="col-sm-8">{{ b.cancellationReason }}</dd> }
          </dl>

          @if ((b.bookingStatus === 'Pending' || b.bookingStatus === 'Confirmed') && b.checkIn > todayIso) {
            <div class="border-top mt-3 pt-3">
              @if (!confirmCancel()) {
                <button class="btn btn-outline-danger btn-sm" (click)="confirmCancel.set(true)"><i class="bi bi-x-circle"></i> Cancel booking</button>
              } @else {
                <textarea class="form-control form-control-sm mb-2" rows="2" placeholder="Reason (optional)" #reason></textarea>
                <button class="btn btn-danger btn-sm me-2" (click)="cancel(reason.value)">Confirm cancellation</button>
                <button class="btn btn-link btn-sm" (click)="confirmCancel.set(false)">{{ 'common.back' | t }}</button>
              }
            </div>
          }

          @if (b.bookingStatus === 'Completed') {
            <div class="border-top mt-3 pt-3">
              @if (reviewed()) { <div class="alert alert-success small mb-0">Thank you! Your review will appear after moderation.</div> }
              @else {
                <h3 class="h6">{{ 'booking.review' | t }}</h3>
                <app-star-input [(value)]="rating" />
                <form [formGroup]="review" (ngSubmit)="submitReview()">
                  <input class="form-control form-control-sm mb-2" formControlName="title" placeholder="Title (optional)">
                  <textarea class="form-control form-control-sm mb-2" rows="3" formControlName="comment" placeholder="Tell other travellers about your stay"></textarea>
                  <button class="btn btn-primary btn-sm" [disabled]="!rating()">{{ 'common.submit' | t }}</button>
                </form>
              }
            </div>
          }
        </div>
      }
    </div>`
})
export class BookingStatusPage {
  number = input<string>();
  code = input<string>();
  protected auth = inject(AuthService);
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  todayIso = today();
  lookup = this.fb.nonNullable.group({ bookingNumber: ['', Validators.required], accessCode: ['', Validators.required] });
  review = this.fb.nonNullable.group({ title: '', comment: '' });
  booking = signal<BookingDto | null>(null);
  busy = signal(false);
  error = signal('');
  confirmCancel = signal(false);
  rating = signal(0);
  reviewed = signal(false);

  constructor() {
    inject(SiteService).setPage('Booking Status');
    effect(() => {
      if (this.number() && this.code()) {
        this.lookup.setValue({ bookingNumber: this.number()!, accessCode: this.code()! });
        this.find();
      }
    });
  }

  find() {
    this.busy.set(true);
    this.error.set('');
    const v = this.lookup.getRawValue();
    this.api.post<BookingDto>('/api/booking/lookup', { bookingNumber: v.bookingNumber.trim(), accessCode: v.accessCode.trim().toUpperCase() }).subscribe({
      next: b => { this.booking.set(b); this.busy.set(false); },
      error: (e: HttpErrorResponse) => { this.booking.set(null); this.error.set(e.status === 404 ? 'No booking found for this number and access code.' : problemMessage(e)); this.busy.set(false); }
    });
  }

  cancel(reason: string) {
    const b = this.booking()!;
    this.api.post<BookingDto>(`/api/booking/${b.bookingNumber}/cancel`, { reason, accessCode: this.lookup.value.accessCode?.toUpperCase() }).subscribe({
      next: r => { this.booking.set(r); this.confirmCancel.set(false); this.toast.success('Booking cancelled.'); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  submitReview() {
    const b = this.booking()!;
    this.api.post('/api/reviews', { bookingNumber: b.bookingNumber, accessCode: this.lookup.value.accessCode?.toUpperCase(), rating: this.rating(), ...this.review.getRawValue() }).subscribe({
      next: () => this.reviewed.set(true),
      error: e => this.toast.error(problemMessage(e))
    });
  }
}
