import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { problemMessage } from '../../core/interceptors';
import { BookingDto, GalleryItemDto, HomestayDetail, HomestayListItem, Paged, ReviewDto, RoomDto } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { MapComponent } from '../../shared/map.component';
import { MediaPipe, NprPipe } from '../../shared/pipes';
import { EmptyStateComponent, ImageUploadComponent, PagerComponent, SpinnerComponent, StarsComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });

// =====================================================================================
// Homestay list / verification queue
// =====================================================================================
@Component({
  selector: 'app-homestays-admin',
  imports: [RouterLink, DatePipe, MediaPipe, NprPipe, StatusBadgeComponent, StarsComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <h1 class="h4 mb-0"><i class="bi bi-house-check me-2"></i>{{ owner() ? 'My Homestays' : 'Homestay Approval' }}</h1>
      @if (owner() || auth.hasPermission('homestays.manage')) {
        <a [routerLink]="base() + '/new'" class="btn btn-sm btn-primary"><i class="bi bi-plus-lg"></i> Register homestay</a>
      }
    </div>
    @if (!owner()) {
      <div class="d-flex flex-wrap gap-2 mb-3">
        <input class="form-control form-control-sm" style="max-width: 260px" placeholder="Search name, owner, address…" (input)="onSearch($any($event.target).value)">
        <div class="btn-group btn-group-sm">
          @for (s of statuses; track s.value) {
            <button class="btn btn-outline-primary" [class.active]="statusFilter() === s.value" (click)="statusFilter.set(s.value); page.set(1)">{{ s.label }}</button>
          }
        </div>
      </div>
    }
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive">
        <table class="table table-hover mb-0">
          <thead><tr><th></th><th>Homestay</th><th>Owner</th><th>Ward</th><th>Rooms</th><th>From</th><th>Rating</th><th>Status</th><th>Registered</th><th></th></tr></thead>
          <tbody>
            @for (h of list.value().items; track h.id) {
              <tr>
                <td><img [src]="h.coverImage | media" width="64" height="44" class="rounded object-fit-cover" alt=""></td>
                <td><a [routerLink]="[base(), h.id]" class="fw-semibold">{{ h.propertyName }}</a><br><small class="text-body-secondary">{{ h.address }}</small></td>
                <td>{{ h.ownerName }}</td><td>{{ h.municipalityWard ?? '-' }}</td><td>{{ h.roomCount }}</td><td>{{ h.minPrice | npr }}</td>
                <td><app-stars [value]="h.averageRating" [count]="h.reviewCount" /></td>
                <td><app-status [value]="h.status" /></td>
                <td class="small">{{ h.createdAt | date: 'mediumDate' }}</td>
                <td class="table-actions">
                  <a [routerLink]="[base(), h.id]" class="btn btn-sm btn-light" [title]="owner() ? 'Manage' : 'Review'"><i class="bi" [class.bi-pencil]="owner()" [class.bi-clipboard-check]="!owner()"></i></a>
                  @if (h.status === 'Approved') { <a [routerLink]="['/homestays', h.slug]" target="_blank" class="btn btn-sm btn-light" title="View public page"><i class="bi bi-box-arrow-up-right"></i></a> }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty [message]="owner() ? 'You have not registered a homestay yet.' : 'No homestays found.'" /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class HomestaysAdminPage {
  owner = input(false);
  status = input<string>();
  protected auth = inject(AuthService);
  statuses = [{ value: '', label: 'All' }, { value: 'PendingApproval', label: 'Pending' }, { value: 'Approved', label: 'Approved' }, { value: 'Rejected', label: 'Rejected' }, { value: 'Suspended', label: 'Suspended' }];
  statusFilter = signal('');
  search = signal('');
  page = signal(1);
  base = computed(() => this.owner() ? '/owner/homestays' : '/admin/homestays');
  private timer?: ReturnType<typeof setTimeout>;

  list = apiResource<Paged<HomestayListItem>>(() => this.owner()
    ? apiUrl('/api/homestay/mine' + toQuery({ page: this.page() }))
    : apiUrl('/api/homestay/manage' + toQuery({ status: this.statusFilter(), search: this.search(), page: this.page(), sort: 'newest' })), { defaultValue: empty() });

  constructor() {
    effect(() => { if (this.status()) this.statusFilter.set(this.status()!); });
  }

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }
}

// =====================================================================================
// Homestay form: details, location, rooms, photos, verification decision
// =====================================================================================
@Component({
  selector: 'app-homestay-form',
  imports: [ReactiveFormsModule, RouterLink, MediaPipe, NprPipe, StatusBadgeComponent, ImageUploadComponent, MapComponent, SpinnerComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div>
        <a [routerLink]="base()" class="small"><i class="bi bi-arrow-left"></i> Back</a>
        <h1 class="h4 mb-0">{{ id() ? detail.value()?.propertyName ?? 'Homestay' : 'Register homestay' }}</h1>
      </div>
      @if (detail.value(); as h) {
        <div class="d-flex gap-2 align-items-center">
          <app-status [value]="h.status" />
          <a [routerLink]="['/homestays', h.slug]" target="_blank" class="btn btn-sm btn-light"><i class="bi bi-eye"></i> Preview</a>
        </div>
      }
    </div>
    @if (id() && detail.isLoading() && !detail.value()) { <app-spinner /> }

    @if (detail.value(); as h) {
      @if (h.verificationRemarks && h.status !== 'Approved') {
        <div class="alert" [class.alert-danger]="h.status === 'Rejected' || h.status === 'Suspended'" [class.alert-info]="h.status === 'PendingApproval'">
          <b>Municipality remarks:</b> {{ h.verificationRemarks }}
          @if (owner() && h.status === 'Rejected') { <div class="small mt-1">Correct the details and save – the listing will be resubmitted for verification automatically.</div> }
        </div>
      }
      @if (h.status === 'PendingApproval' && owner()) {
        <div class="alert alert-info small"><i class="bi bi-hourglass-split me-1"></i>Your homestay is awaiting verification by the municipality. Meanwhile, add rooms and photos.</div>
      }
      @if (!owner() && auth.hasPermission('homestays.approve')) {
        <div class="card admin-card p-3 mb-3 border-start border-4 border-warning">
          <h2 class="h6">Verification decision</h2>
          <p class="small text-body-secondary mb-2">Check ownership authenticity, safety &amp; compliance standards and quality of information. Registration no.: <b>{{ h.registrationNumber || 'not provided' }}</b></p>
          <textarea class="form-control form-control-sm mb-2" rows="2" placeholder="Remarks (required to reject or suspend)" #remarks></textarea>
          <div class="d-flex gap-2 flex-wrap">
            <button class="btn btn-sm btn-success" (click)="decide('Approved', remarks.value)" [disabled]="h.status === 'Approved'"><i class="bi bi-check-lg"></i> Approve &amp; publish</button>
            <button class="btn btn-sm btn-outline-danger" (click)="decide('Rejected', remarks.value)"><i class="bi bi-arrow-return-left"></i> Return for correction</button>
            <button class="btn btn-sm btn-outline-dark" (click)="decide('Suspended', remarks.value)" [disabled]="h.status === 'Suspended'"><i class="bi bi-pause-circle"></i> Suspend</button>
          </div>
        </div>
      }
    }

    <ul class="nav nav-tabs mb-3">
      <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'details'" (click)="tab.set('details')">Details</button></li>
      <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'rooms'" [disabled]="!id()" (click)="tab.set('rooms')">Rooms &amp; pricing @if (detail.value()) { <span class="badge text-bg-secondary">{{ rooms.value().length }}</span> }</button></li>
      <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'photos'" [disabled]="!id()" (click)="tab.set('photos')">Photos &amp; videos</button></li>
    </ul>

    @switch (tab()) {
      @case ('details') {
        <form class="card admin-card p-4" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="row g-3">
            <div class="col-md-6"><label class="form-label">Property name (English) *</label><input class="form-control" formControlName="propertyName"></div>
            <div class="col-md-6"><label class="form-label">Property name (Nepali)</label><input class="form-control" formControlName="propertyNameNepali"></div>
            <div class="col-md-4"><label class="form-label">Owner name *</label><input class="form-control" formControlName="ownerName"></div>
            <div class="col-md-4"><label class="form-label">Contact no. *</label><input class="form-control" formControlName="contactNo"></div>
            <div class="col-md-4"><label class="form-label">E-mail</label><input type="email" class="form-control" formControlName="email"></div>
            <div class="col-md-8"><label class="form-label">Address *</label><input class="form-control" formControlName="address"></div>
            <div class="col-md-2"><label class="form-label">Ward no.</label><input type="number" min="1" class="form-control" formControlName="municipalityWard"></div>
            <div class="col-md-2"><label class="form-label">Reg. no.</label><input class="form-control" formControlName="registrationNumber"></div>
            <div class="col-md-6"><label class="form-label">Description (English)</label><textarea rows="5" class="form-control" formControlName="description"></textarea></div>
            <div class="col-md-6"><label class="form-label">Description (Nepali)</label><textarea rows="5" class="form-control" formControlName="descriptionNepali"></textarea></div>
            <div class="col-12">
              <label class="form-label">Facilities</label>
              <div class="d-flex flex-wrap gap-3">
                @for (f of facilityOptions.value(); track f) {
                  <div class="form-check"><input class="form-check-input" type="checkbox" [id]="'hf-' + f" [checked]="facilities().has(f)" (change)="toggleFacility(f)"><label class="form-check-label small" [for]="'hf-' + f">{{ f }}</label></div>
                }
              </div>
            </div>
            <div class="col-12"><label class="form-label">House rules</label><textarea rows="2" class="form-control" formControlName="houseRules"></textarea></div>
            <div class="col-md-6"><label class="form-label">Cover image</label><app-image-upload formControlName="coverImage" folder="homestays" /></div>
            @if (!owner()) {
              <div class="col-md-3"><label class="form-label">Owner user ID</label><input type="number" class="form-control" formControlName="ownerUserId"><div class="form-text">Link to a Homestay Owner account</div></div>
              <div class="col-md-3"><div class="form-check mt-4"><input class="form-check-input" type="checkbox" id="feat" formControlName="isFeatured"><label class="form-check-label" for="feat">Featured on home page</label></div></div>
            }
            <div class="col-12">
              <label class="form-label">Location – click on the map to set coordinates</label>
              <div class="row g-2 mb-2">
                <div class="col-6 col-md-3"><input type="number" step="any" class="form-control form-control-sm" formControlName="latitude" placeholder="Latitude"></div>
                <div class="col-6 col-md-3"><input type="number" step="any" class="form-control form-control-sm" formControlName="longitude" placeholder="Longitude"></div>
              </div>
              <app-map [points]="pin()" [pickable]="true" (pick)="setLocation($event)" height="300px" />
            </div>
          </div>
          @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
          <div class="mt-3"><button class="btn btn-primary" [disabled]="busy()">@if (busy()) { <span class="spinner-border spinner-border-sm"></span> } {{ id() ? 'Save changes' : 'Submit for verification' }}</button></div>
        </form>
      }
      @case ('rooms') {
        <div class="card admin-card">
          <div class="table-responsive">
            <table class="table mb-0">
              <thead><tr><th></th><th>Room</th><th>Type</th><th>Capacity</th><th>Price / night</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (r of rooms.value(); track r.id) {
                  <tr>
                    <td><img [src]="r.image | media" width="56" height="40" class="rounded object-fit-cover" alt=""></td>
                    <td>{{ r.roomName }}<br><small class="text-body-secondary">{{ r.facilities.join(', ') }}</small></td>
                    <td>{{ r.roomType }}</td><td>{{ r.capacity }}</td><td>{{ r.price | npr }}</td><td><app-status [value]="r.status" /></td>
                    <td class="table-actions">
                      <button class="btn btn-sm btn-light" (click)="editRoom(r)" aria-label="Edit room"><i class="bi bi-pencil"></i></button>
                      <button class="btn btn-sm btn-light text-danger" (click)="deleteRoom(r)" aria-label="Delete room"><i class="bi bi-trash"></i></button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="p-3 border-top">
            <h2 class="h6">{{ roomId() ? 'Edit room' : 'Add a room' }}</h2>
            <form class="row g-2" [formGroup]="roomForm" (ngSubmit)="saveRoom()">
              <div class="col-md-3"><input class="form-control form-control-sm" formControlName="roomName" placeholder="Room name *"></div>
              <div class="col-md-2">
                <select class="form-select form-select-sm" formControlName="roomType">
                  @for (t of roomTypes; track t) { <option [value]="t">{{ t }}</option> }
                </select>
              </div>
              <div class="col-md-1"><input type="number" min="1" class="form-control form-control-sm" formControlName="capacity" placeholder="Cap."></div>
              <div class="col-md-2"><input type="number" min="0" class="form-control form-control-sm" formControlName="price" placeholder="Price NPR *"></div>
              <div class="col-md-2"><select class="form-select form-select-sm" formControlName="status"><option value="Available">Available</option><option value="Unavailable">Unavailable</option></select></div>
              <div class="col-md-2"><input class="form-control form-control-sm" formControlName="facilities" placeholder="Facilities (comma)"></div>
              <div class="col-md-8"><input class="form-control form-control-sm" formControlName="description" placeholder="Description"></div>
              <div class="col-md-4"><app-image-upload formControlName="image" folder="rooms" /></div>
              <div class="col-12 d-flex gap-2">
                <button class="btn btn-sm btn-primary" [disabled]="roomForm.invalid">{{ roomId() ? 'Update room' : 'Add room' }}</button>
                @if (roomId()) { <button type="button" class="btn btn-sm btn-light" (click)="resetRoom()">Cancel</button> }
              </div>
            </form>
          </div>
        </div>
      }
      @case ('photos') {
        <div class="card admin-card p-3 mb-3">
          <h2 class="h6">Upload photos</h2>
          <div class="row g-2 align-items-end">
            <div class="col-md-5"><input type="file" class="form-control form-control-sm" accept="image/*" multiple #files></div>
            <div class="col-md-4"><input class="form-control form-control-sm" placeholder="Caption (optional)" #cap></div>
            <div class="col-md-3"><button class="btn btn-sm btn-primary w-100" [disabled]="uploading()" (click)="uploadPhotos(files, cap.value)">
              @if (uploading()) { <span class="spinner-border spinner-border-sm"></span> } Upload</button></div>
          </div>
          <h2 class="h6 mt-3">Add YouTube / Vimeo video</h2>
          <div class="input-group input-group-sm" style="max-width: 600px">
            <input class="form-control" placeholder="https://www.youtube.com/watch?v=…" #vurl>
            <button class="btn btn-outline-primary" (click)="addVideo(vurl.value); vurl.value = ''">Add</button>
          </div>
        </div>
        <div class="row g-2">
          @for (m of mediaItems(); track m.id) {
            <div class="col-6 col-md-3 col-xl-2">
              <div class="card admin-card overflow-hidden">
                <img [src]="(m.thumbnailPath || m.filePath) | media" class="w-100 object-fit-cover" style="height: 110px" alt="">
                <div class="p-2 d-flex justify-content-between align-items-center small">
                  <span class="text-truncate">{{ m.fileType }} {{ m.caption }}</span>
                  <button class="btn btn-sm btn-link text-danger p-0" (click)="deleteMedia(m)" aria-label="Delete"><i class="bi bi-trash"></i></button>
                </div>
              </div>
            </div>
          }
        </div>
      }
    }`
})
export class HomestayFormPage {
  id = input<string>();
  owner = input(false);
  protected auth = inject(AuthService);
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  tab = signal<'details' | 'rooms' | 'photos'>('details');
  busy = signal(false);
  uploading = signal(false);
  error = signal('');
  facilities = signal(new Set<string>());
  roomId = signal<number | null>(null);
  roomTypes = ['Single', 'Double', 'Twin', 'Triple', 'Family', 'Dormitory', 'Suite'];
  base = computed(() => this.owner() ? '/owner/homestays' : '/admin/homestays');
  numericId = computed(() => this.id() && this.id() !== 'new' ? +this.id()! : null);

  facilityOptions = apiResource<string[]>(() => apiUrl('/api/homestay/facilities'), { defaultValue: [] });
  detail = apiResource<HomestayDetail>(() => this.numericId() ? apiUrl('/api/homestay/' + this.numericId()) : undefined);
  rooms = apiResource<RoomDto[]>(() => this.numericId() ? apiUrl(`/api/homestay/${this.numericId()}/rooms/manage`) : undefined, { defaultValue: [] });
  private staffMedia = apiResource<Paged<GalleryItemDto>>(() => this.numericId() && this.tab() === 'photos' && this.auth.hasPermission('gallery.manage')
    ? apiUrl('/api/gallery/manage' + toQuery({ homestayId: this.numericId(), pageSize: 100 })) : undefined, { defaultValue: empty() });
  /** Staff see all media (incl. unpublished); owners see what the homestay detail returns. */
  mediaItems = computed<{ id: number; fileType: string; filePath?: string; thumbnailPath?: string; caption?: string }[]>(() =>
    this.auth.hasPermission('gallery.manage') ? this.staffMedia.value().items : [...(this.detail.value()?.photos ?? []), ...(this.detail.value()?.videos ?? [])]);
  private reloadMedia() { this.staffMedia.reload(); this.detail.reload(); }

  form = this.fb.group({
    propertyName: ['', [Validators.required, Validators.maxLength(200)]],
    propertyNameNepali: [''],
    ownerName: [this.auth.isOwner() ? this.auth.user()?.fullName ?? '' : '', Validators.required],
    contactNo: [this.auth.isOwner() ? this.auth.user()?.phone ?? '' : '', Validators.required],
    email: [this.auth.isOwner() ? this.auth.user()?.email ?? '' : '', Validators.email],
    address: ['', Validators.required],
    municipalityWard: [null as number | null],
    registrationNumber: [''],
    description: [''],
    descriptionNepali: [''],
    houseRules: [''],
    coverImage: [null as string | null],
    latitude: [null as number | null],
    longitude: [null as number | null],
    ownerUserId: [null as number | null],
    isFeatured: [false]
  });
  private coords = signal<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  pin = computed(() => {
    const c = this.coords();
    return c.lat && c.lng ? [{ lat: c.lat, lng: c.lng, title: this.form.value.propertyName || 'Homestay', type: 'homestay' }] : [];
  });

  roomForm = this.fb.nonNullable.group({
    roomName: ['', Validators.required], roomType: ['Double'], capacity: [2, [Validators.required, Validators.min(1)]],
    price: [0, [Validators.required, Validators.min(0)]], status: ['Available'], facilities: [''], description: [''], image: [null as string | null]
  });

  constructor() {
    effect(() => {
      const h = this.detail.value();
      if (!h) return;
      this.form.patchValue({ ...h, ownerUserId: h.ownerUserId ?? null } as never);
      this.facilities.set(new Set(h.facilities));
      this.coords.set({ lat: h.latitude ?? null, lng: h.longitude ?? null });
    });
    this.form.controls.latitude.valueChanges.subscribe(lat => this.coords.update(c => ({ ...c, lat })));
    this.form.controls.longitude.valueChanges.subscribe(lng => this.coords.update(c => ({ ...c, lng })));
  }

  toggleFacility(f: string) {
    const s = new Set(this.facilities());
    if (s.has(f)) s.delete(f); else s.add(f);
    this.facilities.set(s);
  }

  setLocation(p: { lat: number; lng: number }) {
    this.form.patchValue({ latitude: p.lat, longitude: p.lng });
  }

  save() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Please complete the required fields.'); return; }
    const body = { ...this.form.getRawValue(), facilities: [...this.facilities()] };
    this.busy.set(true);
    this.error.set('');
    const req = this.numericId() ? this.api.put<HomestayDetail>(`/api/homestay/${this.numericId()}`, body) : this.api.post<HomestayDetail>('/api/homestay', body);
    req.subscribe({
      next: h => {
        this.busy.set(false);
        this.toast.success(this.numericId() ? 'Saved.' : 'Homestay registered and sent for verification. Now add your rooms.');
        if (!this.numericId()) { this.router.navigate([this.base(), h.id]).then(() => this.tab.set('rooms')); }
        else this.detail.reload();
      },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }

  decide(status: string, remarks: string) {
    if (status !== 'Approved' && !remarks.trim()) { this.toast.warning('Please enter remarks.'); return; }
    this.api.post(`/api/homestay/${this.numericId()}/decision`, { status, remarks: remarks || null }).subscribe({
      next: () => { this.toast.success(`Homestay ${status.toLowerCase()}.`); this.detail.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  editRoom(r: RoomDto) {
    this.roomId.set(r.id);
    this.roomForm.setValue({ roomName: r.roomName, roomType: r.roomType, capacity: r.capacity, price: r.price, status: r.status, facilities: r.facilities.join(', '), description: r.description ?? '', image: r.image ?? null });
  }

  resetRoom() {
    this.roomId.set(null);
    this.roomForm.reset();
  }

  saveRoom() {
    const v = this.roomForm.getRawValue();
    const body = { ...v, facilities: v.facilities.split(',').map(s => s.trim()).filter(Boolean) };
    const url = `/api/homestay/${this.numericId()}/rooms`;
    const req = this.roomId() ? this.api.put(`${url}/${this.roomId()}`, body) : this.api.post(url, body);
    req.subscribe({
      next: () => { this.toast.success('Room saved.'); this.resetRoom(); this.rooms.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  deleteRoom(r: RoomDto) {
    if (!confirm(`Delete room "${r.roomName}"?`)) return;
    this.api.delete(`/api/homestay/${this.numericId()}/rooms/${r.id}`).subscribe({
      next: () => { this.toast.success('Room deleted.'); this.rooms.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  uploadPhotos(input: HTMLInputElement, caption: string) {
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    this.uploading.set(true);
    let pending = files.length;
    for (const file of files) {
      const fd = new FormData();
      fd.append('File', file);
      fd.append('FileType', 'Photo');
      fd.append('HomestayId', String(this.numericId()));
      if (caption) fd.append('Caption', caption);
      this.api.upload('/api/gallery', fd).pipe(finalize(() => {
        if (--pending === 0) { this.uploading.set(false); input.value = ''; this.reloadMedia(); }
      })).subscribe({ error: e => this.toast.error(`${file.name}: ${problemMessage(e)}`) });
    }
  }

  addVideo(url: string) {
    if (!url.trim()) return;
    const fd = new FormData();
    fd.append('VideoUrl', url.trim());
    fd.append('FileType', 'Video');
    fd.append('HomestayId', String(this.numericId()));
    this.api.upload('/api/gallery', fd).subscribe({
      next: () => this.reloadMedia(),
      error: e => this.toast.error(problemMessage(e))
    });
  }

  deleteMedia(m: { id: number }) {
    if (!confirm('Delete this item?')) return;
    this.api.delete(`/api/gallery/${m.id}`).subscribe({ next: () => this.reloadMedia(), error: e => this.toast.error(problemMessage(e)) });
  }
}

// =====================================================================================
// Booking management (staff: all; owner: own homestays)
// =====================================================================================
@Component({
  selector: 'app-bookings-admin',
  imports: [ReactiveFormsModule, DatePipe, NprPipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-calendar-check me-2"></i>Booking Management</h1>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Booking no., guest, phone…" (input)="onSearch($any($event.target).value)">
      <select class="form-select form-select-sm" style="max-width: 170px" (change)="statusFilter.set($any($event.target).value); page.set(1)" aria-label="Status">
        <option value="">All statuses</option>
        @for (s of statuses; track s) { <option [value]="s" [selected]="statusFilter() === s">{{ s }}</option> }
      </select>
      <input type="date" class="form-control form-control-sm" style="max-width: 160px" (change)="from.set($any($event.target).value)" aria-label="From">
      <input type="date" class="form-control form-control-sm" style="max-width: 160px" (change)="to.set($any($event.target).value)" aria-label="To">
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive">
        <table class="table table-hover mb-0 small">
          <thead><tr><th>Booking</th><th>Guest</th><th>Homestay / room</th><th>Stay</th><th>Amount</th><th>Status</th><th>Payment</th><th></th></tr></thead>
          <tbody>
            @for (b of list.value().items; track b.id) {
              <tr [class.table-warning]="b.bookingStatus === 'Pending'">
                <td><b>{{ b.bookingNumber }}</b><br><span class="text-body-secondary">{{ b.createdAt | date: 'short' }}</span></td>
                <td>{{ b.guestName }}<br><span class="text-body-secondary">{{ b.contact }}{{ b.nationality ? ' · ' + b.nationality : '' }}</span></td>
                <td>{{ b.homestayName }}<br><span class="text-body-secondary">{{ b.roomName }}</span></td>
                <td class="text-nowrap">{{ b.checkIn | date: 'MMM d' }} → {{ b.checkOut | date: 'MMM d, y' }}<br><span class="text-body-secondary">{{ b.nights }} nights · {{ b.numberOfGuests }} guests</span></td>
                <td>{{ b.totalAmount | npr }}</td>
                <td><app-status [value]="b.bookingStatus" /></td>
                <td><app-status [value]="b.paymentStatus" /></td>
                <td class="table-actions"><button class="btn btn-sm btn-primary" (click)="open(b)">Manage</button></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />

    @if (selected(); as b) {
      <div class="modal d-block" style="background: rgba(0,0,0,.45)" role="dialog" aria-modal="true">
        <div class="modal-dialog modal-lg modal-dialog-scrollable">
          <div class="modal-content">
            <div class="modal-header"><h2 class="modal-title h5">{{ b.bookingNumber }} <app-status [value]="b.bookingStatus" /></h2><button class="btn-close" (click)="selected.set(null)" aria-label="Close"></button></div>
            <div class="modal-body">
              <dl class="row small">
                <dt class="col-sm-3">Guest</dt><dd class="col-sm-9">{{ b.guestName }} · {{ b.contact }} {{ b.email ? '· ' + b.email : '' }}</dd>
                <dt class="col-sm-3">Stay</dt><dd class="col-sm-9">{{ b.homestayName }}, {{ b.roomName }} – {{ b.checkIn | date: 'fullDate' }} to {{ b.checkOut | date: 'fullDate' }} ({{ b.nights }} nights, {{ b.numberOfGuests }} guests)</dd>
                <dt class="col-sm-3">Amount</dt><dd class="col-sm-9">{{ b.pricePerNight | npr }} × {{ b.nights }} = <b>{{ b.totalAmount | npr }}</b></dd>
                @if (b.specialRequest) { <dt class="col-sm-3">Special request</dt><dd class="col-sm-9">{{ b.specialRequest }}</dd> }
                @if (b.ownerRemarks) { <dt class="col-sm-3">Remarks</dt><dd class="col-sm-9">{{ b.ownerRemarks }}</dd> }
                @if (b.cancellationReason) { <dt class="col-sm-3">Cancellation</dt><dd class="col-sm-9">{{ b.cancellationReason }}</dd> }
              </dl>

              @if (b.bookingStatus === 'Pending') {
                <div class="border rounded p-3 mb-3">
                  <h3 class="h6">Respond to request</h3>
                  <textarea class="form-control form-control-sm mb-2" rows="2" placeholder="Message to guest (optional)" #rmk></textarea>
                  <input class="form-control form-control-sm mb-2" placeholder="Suggest alternative dates/room (optional)" #alt>
                  <button class="btn btn-sm btn-success me-2" (click)="respond(b, true, rmk.value, alt.value)"><i class="bi bi-check-lg"></i> Accept &amp; confirm</button>
                  <button class="btn btn-sm btn-outline-danger" (click)="respond(b, false, rmk.value, alt.value)"><i class="bi bi-x-lg"></i> Reject</button>
                </div>
              }
              <div class="d-flex flex-wrap gap-2 mb-3">
                @if (b.bookingStatus === 'Confirmed') { <button class="btn btn-sm btn-primary" (click)="action(b, 'check-in')"><i class="bi bi-door-open"></i> Check in guest</button> }
                @if (b.bookingStatus === 'CheckedIn') { <button class="btn btn-sm btn-primary" (click)="action(b, 'complete')"><i class="bi bi-flag"></i> Check out / complete</button> }
                @if (b.bookingStatus === 'Pending' || b.bookingStatus === 'Confirmed') {
                  <button class="btn btn-sm btn-outline-danger" (click)="cancel(b)"><i class="bi bi-x-circle"></i> Cancel booking</button>
                }
              </div>
              <form class="border rounded p-3" [formGroup]="payment" (ngSubmit)="savePayment(b)">
                <h3 class="h6">Payment</h3>
                <div class="row g-2">
                  <div class="col-sm-4"><select class="form-select form-select-sm" formControlName="paymentStatus">
                    @for (p of paymentStatuses; track p) { <option [value]="p">{{ p }}</option> }</select></div>
                  <div class="col-sm-4"><select class="form-select form-select-sm" formControlName="paymentMethod">
                    <option value="">Method…</option>@for (m of paymentMethods; track m) { <option [value]="m">{{ m }}</option> }</select></div>
                  <div class="col-sm-4"><input class="form-control form-control-sm" formControlName="paymentReference" placeholder="Reference / receipt no."></div>
                </div>
                <button class="btn btn-sm btn-outline-primary mt-2">Update payment</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    }`
})
export class BookingsAdminPage {
  owner = input(false);
  status = input<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  statuses = ['Pending', 'Confirmed', 'CheckedIn', 'Completed', 'Cancelled', 'Rejected'];
  paymentStatuses = ['Unpaid', 'PartiallyPaid', 'Paid', 'Refunded'];
  paymentMethods = ['Cash', 'eSewa', 'Khalti', 'ConnectIPS', 'QR', 'Bank transfer'];
  statusFilter = signal('');
  search = signal('');
  from = signal('');
  to = signal('');
  page = signal(1);
  selected = signal<BookingDto | null>(null);
  payment = inject(FormBuilder).nonNullable.group({ paymentStatus: 'Unpaid', paymentMethod: '', paymentReference: '' });
  private timer?: ReturnType<typeof setTimeout>;

  list = apiResource<Paged<BookingDto>>(() => apiUrl('/api/booking' + toQuery({
    status: this.statusFilter(), search: this.search(), from: this.from(), to: this.to(), page: this.page()
  })), { defaultValue: empty() });

  constructor() {
    effect(() => { if (this.status()) this.statusFilter.set(this.status()!); });
  }

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }

  open(b: BookingDto) {
    this.selected.set(b);
    this.payment.setValue({ paymentStatus: b.paymentStatus, paymentMethod: b.paymentMethod ?? '', paymentReference: b.paymentReference ?? '' });
  }

  private done(b: BookingDto, msg: string) {
    this.toast.success(msg);
    this.selected.set(b);
    this.list.reload();
  }

  respond(b: BookingDto, accept: boolean, remarks: string, alternativeSuggestion: string) {
    this.api.post<BookingDto>(`/api/booking/${b.id}/respond`, { accept, remarks: remarks || null, alternativeSuggestion: alternativeSuggestion || null }).subscribe({
      next: r => this.done(r, accept ? 'Booking confirmed. Overlapping requests were declined automatically.' : 'Booking rejected.'),
      error: e => this.toast.error(problemMessage(e))
    });
  }

  action(b: BookingDto, act: 'check-in' | 'complete') {
    this.api.post<BookingDto>(`/api/booking/${b.id}/${act}`).subscribe({
      next: r => this.done(r, act === 'check-in' ? 'Guest checked in.' : 'Stay completed. The guest has been invited to review.'),
      error: e => this.toast.error(problemMessage(e))
    });
  }

  cancel(b: BookingDto) {
    const reason = prompt('Reason for cancellation (required):');
    if (!reason) return;
    this.api.post<BookingDto>(`/api/booking/${b.id}/cancel`, { reason }).subscribe({
      next: r => this.done(r, 'Booking cancelled.'),
      error: e => this.toast.error(problemMessage(e))
    });
  }

  savePayment(b: BookingDto) {
    const v = this.payment.getRawValue();
    this.api.put<BookingDto>(`/api/booking/${b.id}/payment`, { ...v, paymentMethod: v.paymentMethod || null, paymentReference: v.paymentReference || null }).subscribe({
      next: r => this.done(r, 'Payment updated.'),
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

// =====================================================================================
// Review moderation (staff) / responses (owner)
// =====================================================================================
@Component({
  selector: 'app-reviews-admin',
  imports: [DatePipe, StatusBadgeComponent, StarsComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-star me-2"></i>{{ owner() ? 'Guest Reviews' : 'Review Moderation' }}</h1>
    <div class="btn-group btn-group-sm mb-3">
      @for (s of ['', 'Pending', 'Approved', 'Rejected']; track s) {
        <button class="btn btn-outline-primary" [class.active]="statusFilter() === s" (click)="statusFilter.set(s); page.set(1)">{{ s || 'All' }}</button>
      }
    </div>
    @if (list.isLoading()) { <app-spinner /> }
    @for (r of list.value().items; track r.id) {
      <div class="card admin-card p-3 mb-2">
        <div class="d-flex justify-content-between flex-wrap gap-2">
          <div><b>{{ r.reviewerName }}</b> on <b>{{ r.homestayName }}</b> · <small class="text-body-secondary">{{ r.createdAt | date: 'medium' }}</small><br><app-stars [value]="r.rating" /></div>
          <app-status [value]="r.status" />
        </div>
        @if (r.title) { <div class="fw-semibold mt-1">{{ r.title }}</div> }
        <p class="mb-2">{{ r.comment }}</p>
        @if (r.ownerResponse) { <div class="small bg-body-tertiary rounded p-2 mb-2"><b>Response:</b> {{ r.ownerResponse }}</div> }
        <div class="d-flex flex-wrap gap-2">
          @if (!owner()) {
            @if (r.status !== 'Approved') { <button class="btn btn-sm btn-success" (click)="moderate(r, 'Approved')">Approve</button> }
            @if (r.status !== 'Rejected') { <button class="btn btn-sm btn-outline-danger" (click)="moderate(r, 'Rejected')">Reject</button> }
          }
          <button class="btn btn-sm btn-outline-primary" (click)="respond(r)"><i class="bi bi-reply"></i> {{ r.ownerResponse ? 'Edit response' : 'Respond' }}</button>
        </div>
      </div>
    } @empty { @if (!list.isLoading()) { <app-empty /> } }
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class ReviewsAdminPage {
  owner = input(false);
  status = input<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  statusFilter = signal('');
  page = signal(1);
  list = apiResource<Paged<ReviewDto>>(() => apiUrl('/api/reviews/manage' + toQuery({ status: this.statusFilter(), page: this.page() })), { defaultValue: empty() });

  constructor() {
    effect(() => { if (this.status()) this.statusFilter.set(this.status()!); });
  }

  moderate(r: ReviewDto, status: string) {
    this.api.post(`/api/reviews/${r.id}/moderate`, { status }).subscribe({
      next: () => { this.toast.success(`Review ${status.toLowerCase()}.`); this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  respond(r: ReviewDto) {
    const response = prompt('Your public response:', r.ownerResponse ?? '');
    if (!response) return;
    this.api.post(`/api/reviews/${r.id}/respond`, { response }).subscribe({
      next: () => { this.toast.success('Response saved.'); this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }
}
