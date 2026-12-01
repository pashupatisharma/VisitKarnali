import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { problemMessage } from '../../core/interceptors';
import {
  AlbumDto, DestinationDetail, DestinationListItem, DownloadDto, EventDetail, EventListItem, GalleryItemDto, Paged, PostDetail, PostListItem
} from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { MapComponent } from '../../shared/map.component';
import { FileSizePipe, HumanizePipe, MediaPipe } from '../../shared/pipes';
import { EmptyStateComponent, ImageUploadComponent, PagerComponent, SpinnerComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });
const CONTENT_STATUSES = ['Draft', 'PendingApproval', 'Published', 'Rejected', 'Archived'];
const CATEGORIES = ['Religious', 'Historical', 'Cultural', 'Archaeological', 'Natural', 'Adventure', 'Recreational', 'Other'];

/** Shared list toolbar state with debounced search. */
abstract class ListPage {
  statusFilter = signal('');
  search = signal('');
  page = signal(1);
  private timer?: ReturnType<typeof setTimeout>;
  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }
}

// =====================================================================================
// Destinations (Tourism Information Flow: add → upload media → review & approve → publish)
// =====================================================================================
@Component({
  selector: 'app-destinations-admin',
  imports: [RouterLink, DatePipe, MediaPipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h1 class="h4 mb-0"><i class="bi bi-geo-alt me-2"></i>Tourism Destinations</h1>
      <a routerLink="/admin/destinations/new" class="btn btn-sm btn-primary"><i class="bi bi-plus-lg"></i> Add destination</a>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Search…" (input)="onSearch($any($event.target).value)">
      <select class="form-select form-select-sm" style="max-width: 180px" (change)="statusFilter.set($any($event.target).value); page.set(1)" aria-label="Status">
        <option value="">All statuses</option>
        @for (s of statuses; track s) { <option [value]="s" [selected]="statusFilter() === s">{{ s }}</option> }
      </select>
      <select class="form-select form-select-sm" style="max-width: 180px" (change)="category.set($any($event.target).value); page.set(1)" aria-label="Category">
        <option value="">All categories</option>
        @for (c of categories; track c) { <option [value]="c">{{ c }}</option> }
      </select>
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive">
        <table class="table table-hover mb-0">
          <thead><tr><th></th><th>Name</th><th>Category</th><th>Views</th><th>Status</th><th>Created</th><th></th></tr></thead>
          <tbody>
            @for (d of list.value().items; track d.id) {
              <tr>
                <td><img [src]="d.coverImage | media" width="64" height="44" class="rounded object-fit-cover" alt=""></td>
                <td><a [routerLink]="['/admin/destinations', d.id]" class="fw-semibold">{{ d.nameEnglish }}</a>@if (d.isFeatured) { <i class="bi bi-star-fill text-warning ms-1" title="Featured"></i> }<br><small class="text-body-secondary">{{ d.nameNepali }}</small></td>
                <td>{{ d.category }}</td><td>{{ d.viewCount }}</td><td><app-status [value]="d.status" /></td><td class="small">{{ d.createdAt | date: 'mediumDate' }}</td>
                <td class="table-actions">
                  <a [routerLink]="['/admin/destinations', d.id]" class="btn btn-sm btn-light" aria-label="Edit"><i class="bi bi-pencil"></i></a>
                  @if (d.status === 'Published') { <a [routerLink]="['/destinations', d.slug]" target="_blank" class="btn btn-sm btn-light" aria-label="View"><i class="bi bi-box-arrow-up-right"></i></a> }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class DestinationsAdminPage extends ListPage {
  status = input<string>();
  statuses = CONTENT_STATUSES;
  categories = CATEGORIES;
  category = signal('');
  list = apiResource<Paged<DestinationListItem>>(() => apiUrl('/api/tourism/manage/destination' + toQuery({
    status: this.statusFilter(), category: this.category(), search: this.search(), page: this.page(), sort: 'newest'
  })), { defaultValue: empty() });
  constructor() {
    super();
    effect(() => { if (this.status()) this.statusFilter.set(this.status()!); });
  }
}

@Component({
  selector: 'app-destination-form',
  imports: [ReactiveFormsModule, RouterLink, MediaPipe, StatusBadgeComponent, ImageUploadComponent, MapComponent, SpinnerComponent],
  template: `
    <a routerLink="/admin/destinations" class="small"><i class="bi bi-arrow-left"></i> Destinations</a>
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <h1 class="h4 mb-0">{{ numericId() ? (detail.value()?.nameEnglish ?? 'Destination') : 'New destination' }}</h1>
      @if (detail.value(); as d) { <div class="d-flex gap-2 align-items-center"><app-status [value]="d.status" />
        <a [routerLink]="['/destinations', d.slug]" target="_blank" class="btn btn-sm btn-light" [class.disabled]="d.status !== 'Published'"><i class="bi bi-eye"></i> View</a></div> }
    </div>
    @if (numericId() && detail.isLoading() && !detail.value()) { <app-spinner /> }

    @if (detail.value(); as d) {
      @if (d.reviewRemarks && d.status === 'Rejected') { <div class="alert alert-danger small"><b>Reviewer remarks:</b> {{ d.reviewRemarks }}</div> }
      @if (auth.hasPermission('content.approve') && d.status !== 'Published') {
        <div class="card admin-card p-3 mb-3 border-start border-4 border-warning">
          <h2 class="h6">Review &amp; approve</h2>
          <textarea class="form-control form-control-sm mb-2" rows="2" placeholder="Remarks (required to reject)" #rr></textarea>
          <div class="d-flex gap-2">
            <button class="btn btn-sm btn-success" (click)="review(true, rr.value)"><i class="bi bi-check-lg"></i> Approve &amp; publish</button>
            <button class="btn btn-sm btn-outline-danger" (click)="review(false, rr.value)">Reject</button>
          </div>
        </div>
      }
    }

    <form class="card admin-card p-4 mb-3" [formGroup]="form" (ngSubmit)="save(false)" novalidate>
      <div class="row g-3">
        <div class="col-md-5"><label class="form-label">Name (English) *</label><input class="form-control" formControlName="nameEnglish"></div>
        <div class="col-md-4"><label class="form-label">Name (Nepali)</label><input class="form-control" formControlName="nameNepali"></div>
        <div class="col-md-3"><label class="form-label">Category</label>
          <select class="form-select" formControlName="category">@for (c of categories; track c) { <option [value]="c">{{ c }}</option> }</select></div>
        <div class="col-12"><label class="form-label">Short description</label><input class="form-control" formControlName="shortDescription" maxlength="500"></div>
        <div class="col-md-6"><label class="form-label">Description (English)</label><textarea rows="6" class="form-control" formControlName="description"></textarea></div>
        <div class="col-md-6"><label class="form-label">Description (Nepali)</label><textarea rows="6" class="form-control" formControlName="descriptionNepali"></textarea></div>
        <div class="col-md-4"><label class="form-label">History</label><textarea rows="4" class="form-control" formControlName="history"></textarea></div>
        <div class="col-md-4"><label class="form-label">Religious importance</label><textarea rows="4" class="form-control" formControlName="religiousImportance"></textarea></div>
        <div class="col-md-4"><label class="form-label">Cultural significance</label><textarea rows="4" class="form-control" formControlName="culturalSignificance"></textarea></div>
        <div class="col-md-6"><label class="form-label">Transportation</label><textarea rows="3" class="form-control" formControlName="transportation"></textarea></div>
        <div class="col-md-6"><label class="form-label">Contact details</label><textarea rows="3" class="form-control" formControlName="contactDetails"></textarea></div>
        <div class="col-md-4"><label class="form-label">Opening hours</label><input class="form-control" formControlName="openingHours"></div>
        <div class="col-md-4"><label class="form-label">Entry fee</label><input class="form-control" formControlName="entryFee"></div>
        <div class="col-md-2"><label class="form-label">Ward</label><input type="number" class="form-control" formControlName="wardNo"></div>
        <div class="col-md-2"><div class="form-check mt-4"><input class="form-check-input" type="checkbox" id="df" formControlName="isFeatured"><label class="form-check-label" for="df">Featured</label></div></div>
        <div class="col-md-8"><label class="form-label">Address</label><input class="form-control" formControlName="address"></div>
        <div class="col-md-6"><label class="form-label">Cover image</label><app-image-upload formControlName="coverImage" folder="destinations" /></div>
        <div class="col-md-6">
          <label class="form-label">SEO</label>
          <input class="form-control form-control-sm mb-2" formControlName="metaTitle" placeholder="Meta title">
          <textarea class="form-control form-control-sm" rows="2" formControlName="metaDescription" placeholder="Meta description"></textarea>
        </div>
        <div class="col-12">
          <label class="form-label">GIS location – click the map to set coordinates</label>
          <div class="row g-2 mb-2">
            <div class="col-6 col-md-3"><input type="number" step="any" class="form-control form-control-sm" formControlName="latitude" placeholder="Latitude"></div>
            <div class="col-6 col-md-3"><input type="number" step="any" class="form-control form-control-sm" formControlName="longitude" placeholder="Longitude"></div>
          </div>
          <app-map [points]="pin()" [pickable]="true" (pick)="form.patchValue({ latitude: $event.lat, longitude: $event.lng })" height="300px" />
        </div>
      </div>
      @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
      <div class="d-flex gap-2 mt-3">
        <button class="btn btn-outline-primary" [disabled]="busy()">Save draft</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="save(true)">Save &amp; submit for approval</button>
      </div>
    </form>

    @if (detail.value(); as d) {
      <div class="card admin-card p-3">
        <h2 class="h6">Photos &amp; videos</h2>
        <div class="row g-2 align-items-end mb-3">
          <div class="col-md-5"><input type="file" class="form-control form-control-sm" accept="image/*" multiple #files></div>
          <div class="col-md-4"><input class="form-control form-control-sm" placeholder="Caption" #cap></div>
          <div class="col-md-3"><button class="btn btn-sm btn-primary w-100" [disabled]="uploading()" (click)="upload(files, cap.value)">Upload photos</button></div>
          <div class="col-md-9"><input class="form-control form-control-sm" placeholder="YouTube / Vimeo URL" #vurl></div>
          <div class="col-md-3"><button class="btn btn-sm btn-outline-primary w-100" (click)="addVideo(vurl.value); vurl.value = ''">Add video</button></div>
        </div>
        <div class="row g-2">
          @for (m of mediaList(); track m.id) {
            <div class="col-6 col-md-2">
              <img [src]="(m.thumbnailPath || m.filePath) | media" class="w-100 rounded object-fit-cover" style="height: 90px" alt="">
              <button class="btn btn-sm btn-link text-danger p-0" (click)="deleteMedia(m.id)">Remove</button>
            </div>
          }
        </div>
      </div>
    }`
})
export class DestinationFormPage {
  id = input<string>();
  protected auth = inject(AuthService);
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  categories = CATEGORIES;
  busy = signal(false);
  uploading = signal(false);
  error = signal('');
  numericId = computed(() => this.id() && this.id() !== 'new' ? +this.id()! : null);
  detail = apiResource<DestinationDetail>(() => this.numericId() ? apiUrl('/api/tourism/manage/destination/' + this.numericId()) : undefined);
  mediaList = computed(() => [...(this.detail.value()?.photos ?? []), ...(this.detail.value()?.videos ?? [])]);

  form = inject(FormBuilder).group({
    nameEnglish: ['', [Validators.required, Validators.maxLength(200)]], nameNepali: [''], category: ['Religious'],
    shortDescription: [''], description: [''], descriptionNepali: [''], history: [''], religiousImportance: [''],
    culturalSignificance: [''], transportation: [''], contactDetails: [''], openingHours: [''], entryFee: [''],
    wardNo: [null as number | null], isFeatured: [false], address: [''], coverImage: [null as string | null],
    metaTitle: [''], metaDescription: [''], latitude: [null as number | null], longitude: [null as number | null]
  });
  private coords = signal<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  pin = computed(() => { const c = this.coords(); return c.lat && c.lng ? [{ lat: c.lat, lng: c.lng, title: 'Destination', type: 'destination' }] : []; });

  constructor() {
    effect(() => {
      const d = this.detail.value();
      if (d) this.form.patchValue(d as never);
    });
    this.form.valueChanges.subscribe(v => this.coords.set({ lat: v.latitude ?? null, lng: v.longitude ?? null }));
  }

  save(submit: boolean) {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Name is required.'); return; }
    const body = { ...this.form.getRawValue(), submitForApproval: submit };
    this.busy.set(true);
    this.error.set('');
    const req = this.numericId()
      ? this.api.put<DestinationDetail>(`/api/tourism/destination/${this.numericId()}`, body)
      : this.api.post<DestinationDetail>('/api/tourism/destination', body);
    req.subscribe({
      next: d => {
        this.busy.set(false);
        this.toast.success(d.status === 'PendingApproval' ? 'Saved and submitted for approval.' : 'Saved.');
        if (!this.numericId()) this.router.navigate(['/admin/destinations', d.id]);
        else this.detail.reload();
      },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }

  review(approve: boolean, remarks: string) {
    this.api.post(`/api/tourism/destination/${this.numericId()}/review`, { approve, remarks: remarks || null }).subscribe({
      next: () => { this.toast.success(approve ? 'Published.' : 'Rejected.'); this.detail.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  upload(input: HTMLInputElement, caption: string) {
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    let pending = files.length;
    this.uploading.set(true);
    for (const f of files) {
      const fd = new FormData();
      fd.append('File', f); fd.append('FileType', 'Photo'); fd.append('DestinationId', String(this.numericId()));
      if (caption) fd.append('Caption', caption);
      this.api.upload('/api/gallery', fd).pipe(finalize(() => { if (--pending === 0) { this.uploading.set(false); input.value = ''; this.detail.reload(); } }))
        .subscribe({ error: e => this.toast.error(`${f.name}: ${problemMessage(e)}`) });
    }
  }

  addVideo(url: string) {
    if (!url.trim()) return;
    const fd = new FormData();
    fd.append('VideoUrl', url.trim()); fd.append('FileType', 'Video'); fd.append('DestinationId', String(this.numericId()));
    this.api.upload('/api/gallery', fd).subscribe({ next: () => this.detail.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  deleteMedia(id: number) {
    if (!confirm('Remove this media item?')) return;
    this.api.delete(`/api/gallery/${id}`).subscribe({ next: () => this.detail.reload(), error: e => this.toast.error(problemMessage(e)) });
  }
}

// =====================================================================================
// Events & festivals
// =====================================================================================
@Component({
  selector: 'app-events-admin',
  imports: [RouterLink, DatePipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h1 class="h4 mb-0"><i class="bi bi-calendar-event me-2"></i>Events &amp; Festivals</h1>
      <a routerLink="/admin/events/new" class="btn btn-sm btn-primary"><i class="bi bi-plus-lg"></i> Add event</a>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Search…" (input)="onSearch($any($event.target).value)">
      <select class="form-select form-select-sm" style="max-width: 160px" (change)="type.set($any($event.target).value); page.set(1)" aria-label="Type">
        <option value="">All types</option>@for (t of ['Event', 'Festival', 'Promotion', 'Exhibition']; track t) { <option [value]="t">{{ t }}</option> }
      </select>
      <select class="form-select form-select-sm" style="max-width: 160px" (change)="when.set($any($event.target).value); page.set(1)" aria-label="When">
        <option value="all">All dates</option><option value="upcoming">Upcoming</option><option value="past">Past</option>
      </select>
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive"><table class="table table-hover mb-0">
        <thead><tr><th>Event</th><th>Type</th><th>Dates</th><th>Venue</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (e of list.value().items; track e.id) {
            <tr>
              <td><a [routerLink]="['/admin/events', e.id]" class="fw-semibold">{{ e.eventName }}</a>@if (e.isFeatured) { <i class="bi bi-star-fill text-warning ms-1"></i> }</td>
              <td>{{ e.eventType }}</td><td class="small">{{ e.startDate | date: 'mediumDate' }}@if (e.endDate) { – {{ e.endDate | date: 'mediumDate' }} }</td>
              <td class="small">{{ e.venue }}</td><td><app-status [value]="e.status" /></td>
              <td class="table-actions"><a [routerLink]="['/admin/events', e.id]" class="btn btn-sm btn-light" aria-label="Edit"><i class="bi bi-pencil"></i></a>
                <button class="btn btn-sm btn-light text-danger" (click)="remove(e)" aria-label="Delete"><i class="bi bi-trash"></i></button></td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class EventsAdminPage extends ListPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  type = signal('');
  when = signal('all');
  list = apiResource<Paged<EventListItem>>(() => apiUrl('/api/event/manage' + toQuery({ type: this.type(), when: this.when(), search: this.search(), page: this.page() })), { defaultValue: empty() });

  remove(e: EventListItem) {
    if (!confirm(`Delete "${e.eventName}"?`)) return;
    this.api.delete(`/api/event/${e.id}`).subscribe({ next: () => { this.toast.success('Deleted.'); this.list.reload(); }, error: err => this.toast.error(problemMessage(err)) });
  }
}

@Component({
  selector: 'app-event-form',
  imports: [ReactiveFormsModule, RouterLink, DatePipe, ImageUploadComponent, MapComponent, PagerComponent],
  template: `
    <a routerLink="/admin/events" class="small"><i class="bi bi-arrow-left"></i> Events</a>
    <h1 class="h4 mb-3">{{ numericId() ? 'Edit event' : 'New event' }}</h1>
    <form class="card admin-card p-4 mb-3" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <div class="row g-3">
        <div class="col-md-5"><label class="form-label">Event name (English) *</label><input class="form-control" formControlName="eventName"></div>
        <div class="col-md-4"><label class="form-label">Event name (Nepali)</label><input class="form-control" formControlName="eventNameNepali"></div>
        <div class="col-md-3"><label class="form-label">Type</label><select class="form-select" formControlName="eventType">
          @for (t of ['Event', 'Festival', 'Promotion', 'Exhibition']; track t) { <option [value]="t">{{ t }}</option> }</select></div>
        <div class="col-md-3"><label class="form-label">Start *</label><input type="datetime-local" class="form-control" formControlName="startDate"></div>
        <div class="col-md-3"><label class="form-label">End</label><input type="datetime-local" class="form-control" formControlName="endDate"></div>
        <div class="col-md-4"><label class="form-label">Venue</label><input class="form-control" formControlName="venue"></div>
        <div class="col-md-2"><label class="form-label">Destination ID</label><input type="number" class="form-control" formControlName="destinationId"></div>
        <div class="col-md-6"><label class="form-label">Description (English)</label><textarea rows="5" class="form-control" formControlName="description"></textarea></div>
        <div class="col-md-6"><label class="form-label">Description (Nepali)</label><textarea rows="5" class="form-control" formControlName="descriptionNepali"></textarea></div>
        <div class="col-md-4"><label class="form-label">Organizer</label><input class="form-control" formControlName="organizer"></div>
        <div class="col-md-4"><label class="form-label">Contact info</label><input class="form-control" formControlName="contactInfo"></div>
        <div class="col-md-4"><label class="form-label">Status</label><select class="form-select" formControlName="status">
          @for (s of statuses; track s) { <option [value]="s">{{ s }}</option> }</select>
          <div class="form-text">Publishing needs content-approval permission; otherwise it goes to Pending Approval.</div></div>
        <div class="col-md-3"><div class="form-check"><input class="form-check-input" type="checkbox" id="ef" formControlName="isFeatured"><label class="form-check-label" for="ef">Featured / promotion banner</label></div></div>
        <div class="col-md-3"><div class="form-check"><input class="form-check-input" type="checkbox" id="er" formControlName="allowRegistration"><label class="form-check-label" for="er">Allow registration</label></div></div>
        <div class="col-md-3"><label class="form-label">Max participants</label><input type="number" class="form-control" formControlName="maxParticipants"></div>
        <div class="col-md-6"><label class="form-label">Image</label><app-image-upload formControlName="image" folder="events" /></div>
        <div class="col-md-6">
          <label class="form-label">Location (click map)</label>
          <app-map [points]="pin()" [pickable]="true" (pick)="form.patchValue({ latitude: $event.lat, longitude: $event.lng })" height="200px" />
        </div>
      </div>
      @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
      <button class="btn btn-primary mt-3" [disabled]="busy()">Save</button>
    </form>

    @if (numericId()) {
      <div class="card admin-card p-3">
        <h2 class="h6">Registered participants ({{ participants.value().totalCount }})</h2>
        <div class="table-responsive"><table class="table table-sm small mb-0">
          <thead><tr><th>Name</th><th>Phone</th><th>E-mail</th><th>People</th><th>Country</th><th>Registered</th></tr></thead>
          @for (p of participants.value().items; track p.id) {
            <tr><td>{{ p.name }}</td><td>{{ p.phone }}</td><td>{{ p.email }}</td><td>{{ p.numberOfPeople }}</td><td>{{ p.country }}</td><td>{{ p.registeredUtc | date: 'short' }}</td></tr>
          }
        </table></div>
        <app-pager [page]="participants.value().page" [totalPages]="participants.value().totalPages" [totalCount]="participants.value().totalCount" (pageChange)="pPage.set($event)" />
      </div>
    }`
})
export class EventFormPage {
  id = input<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  statuses = CONTENT_STATUSES;
  busy = signal(false);
  error = signal('');
  pPage = signal(1);
  numericId = computed(() => this.id() && this.id() !== 'new' ? +this.id()! : null);
  detail = apiResource<EventDetail>(() => this.numericId() ? apiUrl('/api/event/manage/' + this.numericId()) : undefined);
  participants = apiResource<Paged<{ id: number; name: string; email?: string; phone: string; numberOfPeople: number; country?: string; registeredUtc: string }>>(
    () => this.numericId() ? apiUrl(`/api/event/${this.numericId()}/participants` + toQuery({ page: this.pPage() })) : undefined, { defaultValue: empty() });

  form = inject(FormBuilder).group({
    eventName: ['', Validators.required], eventNameNepali: [''], eventType: ['Event'], startDate: ['', Validators.required], endDate: [''],
    venue: [''], destinationId: [null as number | null], description: [''], descriptionNepali: [''], organizer: [''], contactInfo: [''],
    status: ['Draft'], isFeatured: [false], allowRegistration: [false], maxParticipants: [null as number | null], image: [null as string | null],
    latitude: [null as number | null], longitude: [null as number | null]
  });
  private coords = signal<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  pin = computed(() => { const c = this.coords(); return c.lat && c.lng ? [{ lat: c.lat, lng: c.lng, title: 'Event', type: 'event' }] : []; });

  constructor() {
    effect(() => {
      const e = this.detail.value();
      if (e) this.form.patchValue({ ...e, startDate: e.startDate?.slice(0, 16), endDate: e.endDate?.slice(0, 16) ?? '' } as never);
    });
    this.form.valueChanges.subscribe(v => this.coords.set({ lat: v.latitude ?? null, lng: v.longitude ?? null }));
  }

  save() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Name and start date are required.'); return; }
    const v = this.form.getRawValue();
    const body = { ...v, endDate: v.endDate || null };
    this.busy.set(true);
    this.error.set('');
    const req = this.numericId() ? this.api.put<EventDetail>(`/api/event/${this.numericId()}`, body) : this.api.post<EventDetail>('/api/event', body);
    req.subscribe({
      next: e => {
        this.busy.set(false);
        this.toast.success(e.status === 'PendingApproval' ? 'Saved – awaiting approval.' : 'Saved.');
        if (!this.numericId()) this.router.navigate(['/admin/events', e.id]); else this.detail.reload();
      },
      error: err => { this.error.set(problemMessage(err)); this.busy.set(false); }
    });
  }
}

// =====================================================================================
// Gallery management (photo/video upload, albums)
// =====================================================================================
@Component({
  selector: 'app-gallery-admin',
  imports: [ReactiveFormsModule, MediaPipe, FileSizePipe, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-camera me-2"></i>Gallery Management</h1>
    <div class="row g-3 mb-3">
      <div class="col-lg-7">
        <div class="card admin-card p-3 h-100">
          <h2 class="h6">Upload</h2>
          <div class="row g-2">
            <div class="col-md-4"><select class="form-select form-select-sm" #ft><option value="Photo">Photo</option><option value="Video">Video file</option></select></div>
            <div class="col-md-8"><input type="file" class="form-control form-control-sm" multiple accept="image/*,video/mp4,video/webm" #files></div>
            <div class="col-md-6"><input class="form-control form-control-sm" placeholder="Caption (English)" #cap></div>
            <div class="col-md-6"><select class="form-select form-select-sm" #alb><option value="">No album</option>
              @for (a of albums.value(); track a.id) { <option [value]="a.id">{{ a.name }}</option> }</select></div>
            <div class="col-12"><button class="btn btn-sm btn-primary" [disabled]="uploading()" (click)="upload(files, ft.value, cap.value, alb.value)">
              @if (uploading()) { <span class="spinner-border spinner-border-sm"></span> } Upload</button>
              <span class="small text-body-secondary ms-2">Photos ≤ 5 MB (thumbnails generated automatically) · videos ≤ 100 MB</span></div>
            <div class="col-md-9"><input class="form-control form-control-sm" placeholder="…or YouTube / Vimeo URL" #vurl></div>
            <div class="col-md-3"><button class="btn btn-sm btn-outline-primary w-100" (click)="addVideo(vurl.value, cap.value, alb.value); vurl.value = ''">Add video link</button></div>
          </div>
        </div>
      </div>
      <div class="col-lg-5">
        <div class="card admin-card p-3 h-100">
          <h2 class="h6">Albums</h2>
          <div class="input-group input-group-sm mb-2"><input class="form-control" placeholder="New album name" #an>
            <button class="btn btn-outline-primary" (click)="addAlbum(an.value); an.value = ''">Add</button></div>
          <ul class="list-group list-group-flush small album-list">
            @for (a of albums.value(); track a.id) {
              <li class="list-group-item d-flex justify-content-between align-items-center px-0">
                <button class="btn btn-link btn-sm p-0 text-start" (click)="albumFilter.set(a.id); page.set(1)">{{ a.name }}</button>
                <span><span class="badge text-bg-light">{{ a.photoCount }} photos · {{ a.videoCount }} videos</span>
                  <button class="btn btn-sm btn-link text-danger" (click)="deleteAlbum(a)" aria-label="Delete album"><i class="bi bi-trash"></i></button></span>
              </li>
            }
          </ul>
        </div>
      </div>
    </div>

    <div class="d-flex gap-2 mb-2 flex-wrap">
      <div class="btn-group btn-group-sm">
        @for (t of ['', 'Photo', 'Video']; track t) { <button class="btn btn-outline-primary" [class.active]="typeFilter() === t" (click)="typeFilter.set(t); page.set(1)">{{ t || 'All' }}</button> }
      </div>
      @if (albumFilter()) { <button class="btn btn-sm btn-light" (click)="albumFilter.set(null)">Album filter ×</button> }
    </div>
    @if (list.isLoading()) { <app-spinner /> }
    <div class="row g-2">
      @for (g of list.value().items; track g.id) {
        <div class="col-6 col-md-3 col-xl-2">
          <div class="card admin-card overflow-hidden h-100" [class.opacity-50]="!g.isPublished">
            <img [src]="(g.thumbnailPath || g.filePath) | media" class="w-100 object-fit-cover" style="height: 120px" alt="">
            <div class="p-2 small">
              <div class="text-truncate" [title]="g.caption ?? ''">{{ g.caption || '(no caption)' }}</div>
              <div class="text-body-secondary">{{ g.fileType }} · {{ g.fileSize | fileSize }}</div>
              <div class="d-flex justify-content-between mt-1">
                <button class="btn btn-sm btn-link p-0" (click)="togglePublish(g)">{{ g.isPublished ? 'Hide' : 'Publish' }}</button>
                <button class="btn btn-sm btn-link p-0" (click)="editCaption(g)">Caption</button>
                <button class="btn btn-sm btn-link text-danger p-0" (click)="remove(g)" aria-label="Delete"><i class="bi bi-trash"></i></button>
              </div>
            </div>
          </div>
        </div>
      } @empty { @if (!list.isLoading()) { <app-empty /> } }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`,
  styles: `.album-list { max-height: 200px; overflow: auto; }`
})
export class GalleryAdminPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  page = signal(1);
  typeFilter = signal('');
  albumFilter = signal<number | null>(null);
  uploading = signal(false);
  albums = apiResource<AlbumDto[]>(() => apiUrl('/api/gallery/albums/manage'), { defaultValue: [] });
  list = apiResource<Paged<GalleryItemDto>>(() => apiUrl('/api/gallery/manage' + toQuery({ fileType: this.typeFilter(), albumId: this.albumFilter(), page: this.page(), pageSize: 24 })), { defaultValue: empty() });

  upload(input: HTMLInputElement, fileType: string, caption: string, albumId: string) {
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    let pending = files.length;
    this.uploading.set(true);
    for (const f of files) {
      const fd = new FormData();
      fd.append('File', f); fd.append('FileType', fileType);
      if (caption) fd.append('Caption', caption);
      if (albumId) fd.append('AlbumId', albumId);
      this.api.upload('/api/gallery', fd).pipe(finalize(() => { if (--pending === 0) { this.uploading.set(false); input.value = ''; this.reload(); } }))
        .subscribe({ error: e => this.toast.error(`${f.name}: ${problemMessage(e)}`) });
    }
  }

  addVideo(url: string, caption: string, albumId: string) {
    if (!url.trim()) return;
    const fd = new FormData();
    fd.append('VideoUrl', url.trim()); fd.append('FileType', 'Video');
    if (caption) fd.append('Caption', caption);
    if (albumId) fd.append('AlbumId', albumId);
    this.api.upload('/api/gallery', fd).subscribe({ next: () => this.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  private update(g: GalleryItemDto, patch: Partial<GalleryItemDto>) {
    const body = { caption: g.caption, captionNepali: g.captionNepali, displayOrder: g.displayOrder, isPublished: g.isPublished, albumId: g.albumId, ...patch };
    this.api.put(`/api/gallery/${g.id}`, body).subscribe({ next: () => this.list.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  togglePublish(g: GalleryItemDto) { this.update(g, { isPublished: !g.isPublished }); }

  editCaption(g: GalleryItemDto) {
    const caption = prompt('Caption:', g.caption ?? '');
    if (caption !== null) this.update(g, { caption });
  }

  remove(g: GalleryItemDto) {
    if (!confirm('Delete this item permanently?')) return;
    this.api.delete(`/api/gallery/${g.id}`).subscribe({ next: () => this.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  addAlbum(name: string) {
    if (!name.trim()) return;
    this.api.post('/api/gallery/albums', { name: name.trim(), isPublished: true }).subscribe({ next: () => this.albums.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  deleteAlbum(a: AlbumDto) {
    if (!confirm(`Delete album "${a.name}"? Its items stay in the gallery.`)) return;
    this.api.delete(`/api/gallery/albums/${a.id}`).subscribe({ next: () => this.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  private reload() { this.list.reload(); this.albums.reload(); }
}

// =====================================================================================
// CMS posts: news, notices, articles, blogs, pages
// =====================================================================================
@Component({
  selector: 'app-posts-admin',
  imports: [RouterLink, DatePipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h1 class="h4 mb-0"><i class="bi bi-newspaper me-2"></i>News, Notices &amp; Articles</h1>
      <a routerLink="/admin/content/new" class="btn btn-sm btn-primary"><i class="bi bi-plus-lg"></i> New post</a>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Search…" (input)="onSearch($any($event.target).value)">
      <div class="btn-group btn-group-sm">
        @for (t of ['', 'News', 'Notice', 'Article', 'Blog', 'Page']; track t) { <button class="btn btn-outline-primary" [class.active]="type() === t" (click)="type.set(t); page.set(1)">{{ t || 'All' }}</button> }
      </div>
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive"><table class="table table-hover mb-0">
        <thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Published</th><th>Views</th><th></th></tr></thead>
        <tbody>
          @for (p of list.value().items; track p.id) {
            <tr>
              <td>@if (p.isPinned) { <i class="bi bi-pin-angle-fill text-warning"></i> }<a [routerLink]="['/admin/content', p.id]" class="fw-semibold">{{ p.title }}</a><br><small class="text-body-secondary">/{{ p.slug }}</small></td>
              <td>{{ p.postType }}</td><td><app-status [value]="p.status" /></td><td class="small">{{ p.publishedAt | date: 'mediumDate' }}</td><td>{{ p.viewCount }}</td>
              <td class="table-actions"><a [routerLink]="['/admin/content', p.id]" class="btn btn-sm btn-light" aria-label="Edit"><i class="bi bi-pencil"></i></a>
                <button class="btn btn-sm btn-light text-danger" (click)="remove(p)" aria-label="Delete"><i class="bi bi-trash"></i></button></td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class PostsAdminPage extends ListPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  type = signal('');
  list = apiResource<Paged<PostListItem>>(() => apiUrl('/api/content/manage' + toQuery({ type: this.type(), search: this.search(), page: this.page() })), { defaultValue: empty() });

  remove(p: PostListItem) {
    if (!confirm(`Delete "${p.title}"?`)) return;
    this.api.delete(`/api/content/${p.id}`).subscribe({ next: () => { this.toast.success('Deleted.'); this.list.reload(); }, error: e => this.toast.error(problemMessage(e)) });
  }
}

@Component({
  selector: 'app-post-form',
  imports: [ReactiveFormsModule, RouterLink, ImageUploadComponent, HumanizePipe],
  template: `
    <a routerLink="/admin/content" class="small"><i class="bi bi-arrow-left"></i> Content</a>
    <h1 class="h4 mb-3">{{ numericId() ? 'Edit post' : 'New post' }}</h1>
    <form class="card admin-card p-4" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <div class="row g-3">
        <div class="col-md-3"><label class="form-label">Type</label><select class="form-select" formControlName="postType">
          @for (t of ['News', 'Notice', 'Article', 'Blog', 'Page']; track t) { <option [value]="t">{{ t }}</option> }</select>
          <div class="form-text">Use type "Page" with slug <code>about</code>, <code>privacy-policy</code> or <code>terms-and-conditions</code> for static pages.</div></div>
        <div class="col-md-5"><label class="form-label">Title (English) *</label><input class="form-control" formControlName="title"></div>
        <div class="col-md-4"><label class="form-label">Title (Nepali)</label><input class="form-control" formControlName="titleNepali"></div>
        <div class="col-md-4"><label class="form-label">Slug (URL)</label><input class="form-control" formControlName="slug" placeholder="auto-generated"></div>
        <div class="col-md-4"><label class="form-label">Author</label><input class="form-control" formControlName="author"></div>
        <div class="col-md-4"><label class="form-label">Tags (comma separated)</label><input class="form-control" formControlName="tags"></div>
        <div class="col-12"><label class="form-label">Summary</label><textarea rows="2" class="form-control" formControlName="summary"></textarea></div>
        <div class="col-md-6"><label class="form-label">Body (English, HTML allowed)</label><textarea rows="12" class="form-control font-monospace small" formControlName="body"></textarea></div>
        <div class="col-md-6"><label class="form-label">Body (Nepali)</label><textarea rows="12" class="form-control font-monospace small" formControlName="bodyNepali"></textarea></div>
        <div class="col-md-6"><label class="form-label">Featured image</label><app-image-upload formControlName="image" folder="posts" /></div>
        <div class="col-md-3"><label class="form-label">Status</label><select class="form-select" formControlName="status">
          @for (s of statuses; track s) { <option [value]="s">{{ s | humanize }}</option> }</select></div>
        <div class="col-md-3"><label class="form-label">Publish at</label><input type="datetime-local" class="form-control" formControlName="publishedAt">
          <div class="form-check mt-2"><input class="form-check-input" type="checkbox" id="pin" formControlName="isPinned"><label class="form-check-label" for="pin">Pin to top</label></div></div>
        <div class="col-md-6"><label class="form-label">Meta title</label><input class="form-control" formControlName="metaTitle"></div>
        <div class="col-md-6"><label class="form-label">Meta description</label><input class="form-control" formControlName="metaDescription"></div>
      </div>
      @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
      <button class="btn btn-primary mt-3" [disabled]="busy()">Save</button>
    </form>`
})
export class PostFormPage {
  id = input<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  statuses = CONTENT_STATUSES;
  busy = signal(false);
  error = signal('');
  numericId = computed(() => this.id() && this.id() !== 'new' ? +this.id()! : null);
  detail = apiResource<PostDetail>(() => this.numericId() ? apiUrl('/api/content/manage/' + this.numericId()) : undefined);
  form = inject(FormBuilder).group({
    postType: ['News'], title: ['', Validators.required], titleNepali: [''], slug: [''], author: [''], tags: [''], summary: [''],
    body: [''], bodyNepali: [''], image: [null as string | null], status: ['Draft'], publishedAt: [''], isPinned: [false], metaTitle: [''], metaDescription: ['']
  });

  constructor() {
    effect(() => {
      const p = this.detail.value();
      if (p) this.form.patchValue({ ...p, tags: p.tags.join(', '), publishedAt: p.publishedAt?.slice(0, 16) ?? '' } as never);
    });
  }

  save() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Title is required.'); return; }
    const v = this.form.getRawValue();
    const body = { ...v, slug: v.slug || null, publishedAt: v.publishedAt || null, tags: (v.tags ?? '').split(',').map(t => t.trim()).filter(Boolean) };
    this.busy.set(true);
    this.error.set('');
    const req = this.numericId() ? this.api.put<PostDetail>(`/api/content/${this.numericId()}`, body) : this.api.post<PostDetail>('/api/content', body);
    req.subscribe({
      next: p => {
        this.busy.set(false);
        this.toast.success(p.status === 'PendingApproval' ? 'Saved – awaiting approval.' : 'Saved.');
        if (!this.numericId()) this.router.navigate(['/admin/content', p.id]); else this.detail.reload();
      },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

// =====================================================================================
// Downloads
// =====================================================================================
@Component({
  selector: 'app-downloads-admin',
  imports: [DatePipe, FileSizePipe, PagerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-download me-2"></i>Downloads</h1>
    <div class="card admin-card p-3 mb-3">
      <div class="row g-2 align-items-end">
        <div class="col-md-4"><label class="form-label small">File (PDF, Word, Excel ≤ 10 MB)</label><input type="file" class="form-control form-control-sm" accept=".pdf,.doc,.docx,.xls,.xlsx" #file></div>
        <div class="col-md-3"><label class="form-label small">Title *</label><input class="form-control form-control-sm" #title></div>
        <div class="col-md-3"><label class="form-label small">Category</label><input class="form-control form-control-sm" #cat placeholder="Forms, Brochures…"></div>
        <div class="col-md-2"><button class="btn btn-sm btn-primary w-100" (click)="upload(file, title, cat.value)">Upload</button></div>
      </div>
    </div>
    <div class="card admin-card"><div class="table-responsive"><table class="table mb-0">
      <thead><tr><th>Title</th><th>Category</th><th>File</th><th>Size</th><th>Downloads</th><th>Uploaded</th><th></th></tr></thead>
      @for (d of list.value().items; track d.id) {
        <tr><td>{{ d.title }}</td><td>{{ d.category }}</td><td class="small">{{ d.originalFileName }}</td><td>{{ d.fileSize | fileSize }}</td><td>{{ d.downloadCount }}</td>
          <td class="small">{{ d.createdAt | date: 'mediumDate' }}</td>
          <td class="table-actions"><button class="btn btn-sm btn-light text-danger" (click)="remove(d)" aria-label="Delete"><i class="bi bi-trash"></i></button></td></tr>
      }
    </table></div>
    @if (!list.value().items.length) { <app-empty /> }</div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class DownloadsAdminPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  page = signal(1);
  list = apiResource<Paged<DownloadDto>>(() => apiUrl('/api/downloads' + toQuery({ page: this.page() })), { defaultValue: empty() });

  upload(file: HTMLInputElement, title: HTMLInputElement, category: string) {
    const f = file.files?.[0];
    if (!f || !title.value.trim()) { this.toast.warning('Choose a file and enter a title.'); return; }
    const fd = new FormData();
    fd.append('File', f); fd.append('Title', title.value.trim()); fd.append('IsPublished', 'true');
    if (category) fd.append('Category', category);
    this.api.upload('/api/downloads', fd).subscribe({
      next: () => { this.toast.success('Uploaded.'); file.value = ''; title.value = ''; this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  remove(d: DownloadDto) {
    if (!confirm(`Delete "${d.title}"?`)) return;
    this.api.delete(`/api/downloads/${d.id}`).subscribe({ next: () => this.list.reload(), error: e => this.toast.error(problemMessage(e)) });
  }
}
