import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { problemMessage } from '../../core/interceptors';
import { ComplaintDto, InquiryDto, LabelValue, Paged, UserListItem } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { CHART_COLORS, ChartComponent } from '../../shared/chart.component';
import { MapComponent } from '../../shared/map.component';
import { HumanizePipe, NprPipe } from '../../shared/pipes';
import { EmptyStateComponent, PagerComponent, SpinnerComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });

// =====================================================================================
// Inquiry management (Module 4)
// =====================================================================================
@Component({
  selector: 'app-inquiries-admin',
  imports: [DatePipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-chat-dots me-2"></i>Inquiries</h1>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Search name, e-mail, subject…" (input)="onSearch($any($event.target).value)">
      <div class="btn-group btn-group-sm">
        @for (s of ['', 'New', 'Replied', 'Closed']; track s) { <button class="btn btn-outline-primary" [class.active]="statusFilter() === s" (click)="statusFilter.set(s); page.set(1)">{{ s || 'All' }}</button> }
      </div>
    </div>
    <div class="row g-3">
      <div class="col-lg-5">
        <div class="list-group shadow-sm">
          @if (list.isLoading()) { <app-spinner /> }
          @for (i of list.value().items; track i.id) {
            <button class="list-group-item list-group-item-action" [class.active]="selected()?.id === i.id" (click)="selected.set(i)">
              <div class="d-flex justify-content-between"><b class="text-truncate">{{ i.subject }}</b><app-status [value]="i.status" /></div>
              <small>{{ i.name }} · {{ i.createdAt | date: 'short' }}{{ i.homestayName ? ' · ' + i.homestayName : '' }}</small>
            </button>
          } @empty { @if (!list.isLoading()) { <app-empty /> } }
        </div>
        <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />
      </div>
      <div class="col-lg-7">
        @if (selected(); as i) {
          <div class="card admin-card p-3">
            <h2 class="h5">{{ i.subject }}</h2>
            <p class="small text-body-secondary mb-2">{{ i.name }} · <a [href]="'mailto:' + i.email">{{ i.email }}</a>{{ i.phone ? ' · ' + i.phone : '' }}{{ i.country ? ' · ' + i.country : '' }}<br>
              {{ i.createdAt | date: 'medium' }}{{ i.destinationName ? ' · about ' + i.destinationName : '' }}{{ i.homestayName ? ' · about ' + i.homestayName : '' }}</p>
            <div class="bg-body-tertiary rounded p-3 mb-3" style="white-space: pre-wrap">{{ i.message }}</div>
            @if (i.reply) {
              <div class="border-start border-3 border-success ps-3 mb-3"><small class="text-body-secondary">Replied {{ i.repliedAt | date: 'medium' }}</small><div style="white-space: pre-wrap">{{ i.reply }}</div></div>
            }
            @if (i.status !== 'Closed') {
              <textarea class="form-control mb-2" rows="5" placeholder="Write a reply – it will be e-mailed to the visitor" #reply></textarea>
              <div class="d-flex gap-2">
                <button class="btn btn-primary btn-sm" (click)="send(i, reply.value, false)"><i class="bi bi-send"></i> Send reply</button>
                <button class="btn btn-outline-primary btn-sm" (click)="send(i, reply.value, true)">Send &amp; close</button>
                <button class="btn btn-light btn-sm ms-auto" (click)="close(i)">Close without reply</button>
              </div>
            }
          </div>
        } @else { <div class="text-body-secondary text-center py-5">Select an inquiry to read and reply.</div> }
      </div>
    </div>`
})
export class InquiriesAdminPage {
  owner = input(false);
  status = input<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  statusFilter = signal('');
  search = signal('');
  page = signal(1);
  selected = signal<InquiryDto | null>(null);
  private timer?: ReturnType<typeof setTimeout>;
  list = apiResource<Paged<InquiryDto>>(() => apiUrl('/api/inquiry' + toQuery({ status: this.statusFilter(), search: this.search(), page: this.page() })), { defaultValue: empty() });

  constructor() {
    effect(() => { if (this.status()) this.statusFilter.set(this.status()!); });
  }

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }

  send(i: InquiryDto, reply: string, closeAfterReply: boolean) {
    if (!reply.trim()) { this.toast.warning('Write a reply first.'); return; }
    this.api.post<InquiryDto>(`/api/inquiry/${i.id}/reply`, { reply, closeAfterReply }).subscribe({
      next: r => { this.toast.success('Reply sent.'); this.selected.set(r); this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  close(i: InquiryDto) {
    this.api.post(`/api/inquiry/${i.id}/close`).subscribe({
      next: () => { this.selected.set({ ...i, status: 'Closed' }); this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

// =====================================================================================
// Complaint management workflow
// =====================================================================================
@Component({
  selector: 'app-complaints-admin',
  imports: [RouterLink, DatePipe, HumanizePipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-megaphone me-2"></i>Complaint Management</h1>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Tracking no., title, citizen…" (input)="onSearch($any($event.target).value)">
      <select class="form-select form-select-sm" style="max-width: 200px" (change)="statusFilter.set($any($event.target).value); page.set(1)" aria-label="Status">
        <option value="">All statuses</option>@for (s of statuses; track s) { <option [value]="s">{{ s | humanize }}</option> }
      </select>
      <select class="form-select form-select-sm" style="max-width: 160px" (change)="priority.set($any($event.target).value); page.set(1)" aria-label="Priority">
        <option value="">All priorities</option>@for (p of ['Critical', 'High', 'Medium', 'Low']; track p) { <option [value]="p">{{ p }}</option> }
      </select>
      <select class="form-select form-select-sm" style="max-width: 200px" (change)="department.set($any($event.target).value); page.set(1)" aria-label="Department">
        <option value="">All departments</option>@for (d of departments; track d) { <option [value]="d">{{ d | humanize }}</option> }
      </select>
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive"><table class="table table-hover mb-0 small">
        <thead><tr><th>Tracking no.</th><th>Complaint</th><th>Citizen</th><th>Category</th><th>Priority</th><th>Department</th><th>Status</th><th>Submitted</th></tr></thead>
        <tbody>
          @for (c of list.value().items; track c.id) {
            <tr class="cursor-pointer" [routerLink]="['/admin/complaints', c.id]">
              <td><a [routerLink]="['/admin/complaints', c.id]">{{ c.trackingNumber }}</a></td>
              <td>{{ c.title }}@if (c.hasAttachment) { <i class="bi bi-paperclip ms-1"></i> }</td>
              <td>{{ c.citizenName }}<br><span class="text-body-secondary">{{ c.phone }}</span></td>
              <td>{{ c.category | humanize }}</td><td><app-status [value]="c.priority" /></td><td>{{ c.assignedDepartment | humanize }}</td>
              <td><app-status [value]="c.status" /></td><td>{{ c.createdAt | date: 'short' }}</td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />`
})
export class ComplaintsAdminPage {
  statuses = ['Submitted', 'UnderReview', 'ReturnedForClarification', 'Rejected', 'Assigned', 'InProgress', 'Resolved', 'Closed'];
  departments = ['Tourism', 'Infrastructure', 'LocalAdministration', 'HealthAndSanitation', 'Security', 'Other'];
  statusFilter = signal('');
  priority = signal('');
  department = signal('');
  search = signal('');
  page = signal(1);
  private timer?: ReturnType<typeof setTimeout>;
  list = apiResource<Paged<ComplaintDto>>(() => apiUrl('/api/complaint' + toQuery({
    status: this.statusFilter(), priority: this.priority(), department: this.department(), search: this.search(), page: this.page()
  })), { defaultValue: empty() });

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }
}

@Component({
  selector: 'app-complaint-detail',
  imports: [RouterLink, DatePipe, ReactiveFormsModule, HumanizePipe, StatusBadgeComponent, SpinnerComponent, MapComponent],
  template: `
    <a routerLink="/admin/complaints" class="small"><i class="bi bi-arrow-left"></i> Complaints</a>
    @if (c.isLoading() && !c.value()) { <app-spinner /> }
    @if (c.value(); as c) {
      <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
        <div><h1 class="h4 mb-0">{{ c.title }}</h1><small class="text-body-secondary">{{ c.trackingNumber }} · submitted {{ c.createdAt | date: 'medium' }}</small></div>
        <div class="d-flex gap-2"><app-status [value]="c.priority" /><app-status [value]="c.status" /></div>
      </div>
      <!-- Workflow progress -->
      <div class="d-flex flex-wrap gap-1 mb-3 small">
        @for (s of steps; track s; let i = $index) {
          <span class="badge rounded-pill" [class.text-bg-primary]="stepIndex(c.status) >= i" [class.text-bg-light]="stepIndex(c.status) < i">{{ i + 1 }}. {{ s }}</span>
        }
      </div>
      <div class="row g-3">
        <div class="col-lg-7">
          <div class="card admin-card p-3 mb-3">
            <p style="white-space: pre-wrap">{{ c.description }}</p>
            <dl class="row small mb-0">
              <dt class="col-sm-3">Citizen</dt><dd class="col-sm-9">{{ c.citizenName }} · {{ c.phone }}{{ c.email ? ' · ' + c.email : '' }}{{ c.address ? ' · ' + c.address : '' }}</dd>
              <dt class="col-sm-3">Category</dt><dd class="col-sm-9">{{ c.category | humanize }}</dd>
              @if (c.assignedDepartment) { <dt class="col-sm-3">Assigned to</dt><dd class="col-sm-9">{{ c.assignedDepartment | humanize }}{{ c.assignedToName ? ' – ' + c.assignedToName : '' }}</dd> }
              @if (c.reviewRemarks) { <dt class="col-sm-3">Review remarks</dt><dd class="col-sm-9">{{ c.reviewRemarks }}</dd> }
              @if (c.resolutionDetails) { <dt class="col-sm-3">Resolution</dt><dd class="col-sm-9">{{ c.resolutionDetails }}</dd> }
              @if (c.feedbackRating) { <dt class="col-sm-3">Citizen feedback</dt><dd class="col-sm-9">{{ c.feedbackRating }}/5 ★ {{ c.feedbackComment }}</dd> }
            </dl>
            @if (c.hasAttachment) { <button class="btn btn-sm btn-outline-secondary mt-2 align-self-start" (click)="attachment(c)"><i class="bi bi-paperclip"></i> Download attachment</button> }
          </div>
          @if (c.latitude && c.longitude) { <app-map [points]="[{ lat: c.latitude, lng: c.longitude, title: c.title, type: 'event' }]" height="220px" /> }

          <div class="card admin-card p-3 mt-3">
            <h2 class="h6">Timeline</h2>
            @for (u of c.timeline; track $index) {
              <div class="ps-3 border-start border-2 border-primary mb-2 small">
                <app-status [value]="u.status" /> <span class="text-body-secondary">{{ u.timestampUtc | date: 'medium' }} · {{ u.updatedByName }}</span>
                @if (u.remarks) { <div>{{ u.remarks }}</div> }
              </div>
            }
          </div>
        </div>

        <div class="col-lg-5">
          <div class="card admin-card p-3">
            <h2 class="h6">Next action</h2>
            <form [formGroup]="action">
              @switch (true) {
                @case (c.status === 'Submitted' || c.status === 'ReturnedForClarification') {
                  <p class="small text-body-secondary">Step b – verify authenticity, completeness and classify severity.</p>
                  <div class="row g-2 mb-2">
                    <div class="col-6"><label class="form-label small">Priority</label><select class="form-select form-select-sm" formControlName="priority">
                      @for (p of ['Low', 'Medium', 'High', 'Critical']; track p) { <option [value]="p">{{ p }}</option> }</select></div>
                    <div class="col-6"><label class="form-label small">Category</label><select class="form-select form-select-sm" formControlName="category">
                      @for (cat of categories; track cat) { <option [value]="cat">{{ cat }}</option> }</select></div>
                  </div>
                  <textarea class="form-control form-control-sm mb-2" rows="3" formControlName="remarks" placeholder="Remarks (required to reject/return)"></textarea>
                  <div class="d-flex flex-wrap gap-2">
                    <button type="button" class="btn btn-sm btn-success" (click)="review(c, 'UnderReview')">Accept</button>
                    <button type="button" class="btn btn-sm btn-outline-warning" (click)="review(c, 'ReturnedForClarification')">Return for clarification</button>
                    <button type="button" class="btn btn-sm btn-outline-danger" (click)="review(c, 'Rejected')">Reject</button>
                  </div>
                }
                @case (c.status === 'UnderReview' || c.status === 'Assigned' || c.status === 'InProgress') {
                  <p class="small text-body-secondary">Step c – assign to the responsible department{{ c.status !== 'UnderReview' ? ' (re-assign)' : '' }}.</p>
                  <div class="row g-2 mb-2">
                    <div class="col-6"><select class="form-select form-select-sm" formControlName="department">
                      @for (d of departments; track d) { <option [value]="d">{{ d | humanize }}</option> }</select></div>
                    <div class="col-6"><select class="form-select form-select-sm" formControlName="assignedToUserId">
                      <option [ngValue]="null">No specific officer</option>
                      @for (u of officers.value(); track u.id) { <option [ngValue]="u.id">{{ u.fullName }}</option> }</select></div>
                  </div>
                  <textarea class="form-control form-control-sm mb-2" rows="2" formControlName="remarks" placeholder="Remarks"></textarea>
                  <button type="button" class="btn btn-sm btn-primary mb-3" (click)="assign(c)">{{ c.status === 'UnderReview' ? 'Assign' : 'Re-assign' }}</button>
                  @if (c.status !== 'UnderReview') {
                    <hr>
                    <p class="small text-body-secondary">Step d – record progress (inspection, maintenance, administrative action) or resolve.</p>
                    <textarea class="form-control form-control-sm mb-2" rows="3" formControlName="progress" placeholder="Progress update / resolution details"></textarea>
                    <div class="form-check small mb-2"><input class="form-check-input" type="checkbox" id="pub" formControlName="isPublic"><label class="form-check-label" for="pub">Visible to citizen</label></div>
                    <button type="button" class="btn btn-sm btn-outline-primary me-2" (click)="progress(c)">Add progress</button>
                    <button type="button" class="btn btn-sm btn-success" (click)="resolve(c)">Mark resolved</button>
                  }
                }
                @case (c.status === 'Resolved' || c.status === 'Rejected') {
                  <p class="small text-body-secondary">Step e – close the complaint. The citizen can then rate the resolution.</p>
                  <textarea class="form-control form-control-sm mb-2" rows="2" formControlName="remarks" placeholder="Closing remarks"></textarea>
                  <button type="button" class="btn btn-sm btn-dark" (click)="close(c)">Close complaint</button>
                }
                @default { <p class="small text-body-secondary mb-0">This complaint is closed. No further action is required.</p> }
              }
            </form>
          </div>
        </div>
      </div>
    }`
})
export class ComplaintDetailPage {
  id = input.required<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  steps = ['Submitted', 'Reviewed', 'Assigned', 'In progress', 'Resolved', 'Closed'];
  categories = ['Tourism', 'Infrastructure', 'Service', 'Homestay', 'Sanitation', 'Safety', 'Other'];
  departments = ['Tourism', 'Infrastructure', 'LocalAdministration', 'HealthAndSanitation', 'Security', 'Other'];
  c = apiResource<ComplaintDto>(() => apiUrl('/api/complaint/' + this.id()));
  officers = apiResource<UserListItem[]>(() => apiUrl('/api/users?pageSize=100&isActive=true'), {
    defaultValue: [], parse: (raw: unknown) => ((raw as Paged<UserListItem>).items ?? []).filter(u => u.role !== 'Tourist' && u.role !== 'HomestayOwner')
  });
  action = inject(FormBuilder).group({
    priority: ['Medium'], category: ['Tourism'], remarks: [''], department: ['Tourism'], assignedToUserId: [null as number | null], progress: [''], isPublic: [true]
  });

  constructor() {
    effect(() => {
      const c = this.c.value();
      if (c) this.action.patchValue({ priority: c.priority, category: c.category, department: c.assignedDepartment ?? 'Tourism', assignedToUserId: c.assignedToUserId ?? null, remarks: '', progress: '' });
    });
  }

  stepIndex(s: string) {
    return ({ Submitted: 0, ReturnedForClarification: 0, UnderReview: 1, Rejected: 1, Assigned: 2, InProgress: 3, Resolved: 4, Closed: 5 } as Record<string, number>)[s] ?? 0;
  }

  private run(path: string, body: unknown, msg: string) {
    this.api.post<ComplaintDto>(`/api/complaint/${this.id()}/${path}`, body).subscribe({
      next: r => { this.toast.success(msg); this.c.set(r); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  review(_c: ComplaintDto, decision: string) {
    const v = this.action.getRawValue();
    this.run('review', { decision, priority: v.priority, category: v.category, remarks: v.remarks || null }, 'Review recorded.');
  }

  assign(_c: ComplaintDto) {
    const v = this.action.getRawValue();
    this.run('assign', { department: v.department, assignedToUserId: v.assignedToUserId, remarks: v.remarks || null }, 'Complaint assigned.');
  }

  progress(_c: ComplaintDto) {
    const v = this.action.getRawValue();
    if (!v.progress?.trim()) { this.toast.warning('Enter a progress note.'); return; }
    this.run('progress', { remarks: v.progress, isPublic: v.isPublic }, 'Progress recorded.');
  }

  resolve(_c: ComplaintDto) {
    const v = this.action.getRawValue();
    if (!v.progress?.trim()) { this.toast.warning('Describe the resolution in the progress box.'); return; }
    this.run('resolve', { resolutionDetails: v.progress }, 'Complaint resolved.');
  }

  close(_c: ComplaintDto) {
    this.run('close', { remarks: this.action.value.remarks || null }, 'Complaint closed.');
  }

  attachment(c: ComplaintDto) {
    this.api.download(`/api/complaint/${c.id}/attachment`, `${c.trackingNumber}-attachment`);
  }
}

// =====================================================================================
// Reports & analytics (Module 10)
// =====================================================================================
interface ReportDef { key: string; label: string; endpoint: string; ownerAllowed?: boolean; usesRange: boolean; usesYear?: boolean; }

@Component({
  selector: 'app-reports',
  imports: [ChartComponent, SpinnerComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-bar-chart-line me-2"></i>Reports &amp; Analytics</h1>
    <ul class="nav nav-pills mb-3 gap-1 flex-wrap">
      @for (r of reports(); track r.key) { <li class="nav-item"><button class="nav-link py-1" [class.active]="active().key === r.key" (click)="active.set(r)">{{ r.label }}</button></li> }
    </ul>
    <div class="card admin-card p-3 mb-3">
      <div class="d-flex flex-wrap gap-2 align-items-end">
        @if (active().usesYear) {
          <div><label class="form-label small mb-0">Year</label><input type="number" class="form-control form-control-sm" style="width: 110px" [value]="year()" (change)="year.set(+$any($event.target).value)"></div>
        } @else {
          <div><label class="form-label small mb-0">From</label><input type="date" class="form-control form-control-sm" [value]="from()" (change)="from.set($any($event.target).value)"></div>
          <div><label class="form-label small mb-0">To</label><input type="date" class="form-control form-control-sm" [value]="to()" (change)="to.set($any($event.target).value)"></div>
          <div class="btn-group btn-group-sm">
            @for (p of presets; track p.days) { <button class="btn btn-light" (click)="preset(p.days)">{{ p.label }}</button> }
          </div>
        }
        <button class="btn btn-sm btn-outline-success ms-auto" (click)="csv()"><i class="bi bi-filetype-csv"></i> Export CSV</button>
        <button class="btn btn-sm btn-outline-secondary" (click)="print()"><i class="bi bi-printer"></i> Print</button>
      </div>
    </div>

    @if (data.isLoading()) { <app-spinner /> }
    @if (data.value(); as d) {
      @if (summary().length) {
        <div class="row g-3 mb-3">
          @for (s of summary(); track s.label) {
            <div class="col-6 col-md-3"><div class="card admin-card p-3"><div class="small text-body-secondary">{{ s.label }}</div><div class="fs-4 fw-bold">{{ s.value }}</div></div></div>
          }
        </div>
      }
      @if (chart(); as ch) { <div class="card admin-card p-3 mb-3"><app-chart [config]="ch" height="300px" [label]="active().label" /></div> }
      @for (t of tables(); track t.title) {
        <div class="card admin-card mb-3">
          <div class="p-3 pb-0"><h2 class="h6">{{ t.title }}</h2></div>
          <div class="table-responsive"><table class="table table-sm table-striped mb-0 small">
            <thead><tr>@for (c of t.columns; track c) { <th>{{ c }}</th> }</tr></thead>
            <tbody>
              @for (row of t.rows; track $index) {
                <tr>@for (c of t.columns; track c) { <td>{{ format(row[c]) }}</td> }</tr>
              } @empty { <tr><td [attr.colspan]="t.columns.length" class="text-center text-body-secondary">No data for this period.</td></tr> }
            </tbody>
          </table></div>
        </div>
      }
    }`
})
export class ReportsPage {
  owner = input(false);
  private api = inject(ApiService);
  private all: ReportDef[] = [
    { key: 'visitors', label: 'Visitor Statistics', endpoint: '/api/reports/visitors', usesRange: true },
    { key: 'bookings', label: 'Booking Report', endpoint: '/api/reports/bookings', usesRange: true, ownerAllowed: true },
    { key: 'monthly', label: 'Monthly Tourism', endpoint: '/api/reports/monthly-tourism', usesRange: false, usesYear: true },
    { key: 'popularity', label: 'Destination Popularity', endpoint: '/api/reports/destination-popularity', usesRange: true },
    { key: 'occupancy', label: 'Homestay Occupancy', endpoint: '/api/reports/homestay-occupancy', usesRange: true, ownerAllowed: true },
    { key: 'activity', label: 'User Activity', endpoint: '/api/reports/user-activity', usesRange: true },
    { key: 'inquiries', label: 'Inquiry Report', endpoint: '/api/reports/inquiries', usesRange: true },
    { key: 'events', label: 'Event Participation', endpoint: '/api/reports/event-participation', usesRange: true },
    { key: 'complaints', label: 'Complaint Report', endpoint: '/api/reports/complaints', usesRange: true },
  ];
  reports = computed(() => this.owner() ? this.all.filter(r => r.ownerAllowed) : this.all);
  active = signal<ReportDef>(this.all[0]);
  presets = [{ label: '7d', days: 7 }, { label: '30d', days: 30 }, { label: '90d', days: 90 }, { label: '1y', days: 365 }];
  to = signal(new Date().toISOString().slice(0, 10));
  from = signal(new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  year = signal(new Date().getFullYear());
  private npr = new NprPipe();

  private params = computed(() => this.active().usesYear ? { year: this.year() } : { from: this.from(), to: this.to() });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data = apiResource<any>(() => apiUrl(this.active().endpoint + toQuery(this.params())));

  constructor() {
    effect(() => { if (this.owner()) this.active.set(this.reports()[0]); });
  }

  preset(days: number) {
    this.to.set(new Date().toISOString().slice(0, 10));
    this.from.set(new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10));
  }

  csv() { this.api.download(this.active().endpoint, `${this.active().key}.csv`, { ...this.params(), format: 'csv' }); }
  print() { window.print(); }

  format(v: unknown): string {
    if (v === null || v === undefined) return '-';
    if (typeof v === 'number') return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString();
    return String(v);
  }

  /** KPI tiles per report. */
  summary = computed<{ label: string; value: string }[]>(() => { try { return this.buildSummary(); } catch { return []; } });
  private buildSummary(): { label: string; value: string }[] {
    const d = this.data.value();
    if (!d) return [];
    switch (this.active().key) {
      case 'visitors': return [{ label: 'Page views', value: d.totalPageViews.toLocaleString() }, { label: 'Unique visitors', value: d.uniqueVisitors.toLocaleString() }];
      case 'bookings': return [{ label: 'Bookings', value: String(d.totalBookings) }, { label: 'Revenue', value: this.npr.transform(d.totalRevenue) }, { label: 'Guests', value: String(d.totalGuests) }];
      case 'inquiries': return [{ label: 'Inquiries', value: String(d.total) }, { label: 'Avg. response (hours)', value: d.averageResponseHours ?? '-' }];
      case 'complaints': return [{ label: 'Complaints', value: String(d.total) }, { label: 'Avg. resolution (hours)', value: d.averageResolutionHours ?? '-' }, { label: 'Avg. feedback', value: d.averageFeedbackRating ? d.averageFeedbackRating + ' / 5' : '-' }];
      case 'monthly': {
        const m = d.months as Record<string, number>[];
        const sum = (k: string) => m.reduce((a, r) => a + (r[k] as number), 0);
        return [{ label: 'Visitors', value: sum('visitors').toLocaleString() }, { label: 'Bookings', value: sum('bookings').toLocaleString() },
          { label: 'Guests', value: sum('guests').toLocaleString() }, { label: 'Revenue', value: this.npr.transform(sum('revenue')) }];
      }
      default: return [];
    }
  }

  tables = computed(() => { try { return this.buildTables(); } catch { return []; } });
  private buildTables(): { title: string; columns: string[]; rows: Record<string, unknown>[] }[] {
    const d = this.data.value();
    if (!d) return [];
    const t = (title: string, rows: Record<string, unknown>[] | undefined) => ({ title, columns: rows?.length ? Object.keys(rows[0]) : ['label', 'value'], rows: rows ?? [] });
    switch (this.active().key) {
      case 'visitors': return [t('Daily', d.daily), t('By page type', d.byPageType), t('Top pages', d.topPages)];
      case 'bookings': return [t('By homestay', d.byHomestay), t('By status', d.byStatus), t('By nationality', d.byNationality)];
      case 'monthly': return [t(`Monthly tourism report ${d.year}`, d.months)];
      case 'inquiries': return [t('By status', d.byStatus), t('By homestay', d.byHomestay), t('By destination', d.byDestination), t('By country', d.byCountry)];
      case 'complaints': return [t('By status', d.byStatus), t('By category', d.byCategory), t('By department', d.byDepartment)];
      default: return [t(this.active().label, d)];
    }
  }

  chart = computed(() => { try { return this.buildChart(); } catch { return null; } });
  private buildChart(): ChartConfiguration | null {
    const d = this.data.value();
    if (!d) return null;
    const bar = (labels: string[], values: number[], label: string, color = CHART_COLORS[0]): ChartConfiguration =>
      ({ type: 'bar', data: { labels, datasets: [{ label, data: values, backgroundColor: color, borderRadius: 3 }] }, options: { plugins: { legend: { display: false } } } });
    switch (this.active().key) {
      case 'visitors': return {
        type: 'line',
        data: { labels: d.daily.map((r: { date: string }) => r.date.slice(5)), datasets: [
          { label: 'Page views', data: d.daily.map((r: { pageViews: number }) => r.pageViews), borderColor: CHART_COLORS[0], tension: .3 },
          { label: 'Unique visitors', data: d.daily.map((r: { uniqueVisitors: number }) => r.uniqueVisitors), borderColor: CHART_COLORS[2], tension: .3 }] }
      };
      case 'monthly': return {
        type: 'bar',
        data: { labels: d.months.map((m: { monthName: string }) => m.monthName.slice(0, 3)), datasets: [
          { label: 'Bookings', data: d.months.map((m: { bookings: number }) => m.bookings), backgroundColor: CHART_COLORS[0] },
          { label: 'Guests', data: d.months.map((m: { guests: number }) => m.guests), backgroundColor: CHART_COLORS[1] },
          { label: 'Inquiries', data: d.months.map((m: { inquiries: number }) => m.inquiries), backgroundColor: CHART_COLORS[2] }] }
      };
      case 'bookings': return bar(d.byHomestay.map((r: { homestayName: string }) => r.homestayName), d.byHomestay.map((r: { bookings: number }) => r.bookings), 'Bookings');
      case 'popularity': return bar(d.slice(0, 15).map((r: { name: string }) => r.name), d.slice(0, 15).map((r: { viewsInPeriod: number }) => r.viewsInPeriod), 'Views', CHART_COLORS[3]);
      case 'occupancy': return bar(d.map((r: { homestayName: string }) => r.homestayName), d.map((r: { occupancyPercent: number }) => r.occupancyPercent), 'Occupancy %', CHART_COLORS[1]);
      case 'events': return bar(d.map((r: { eventName: string }) => r.eventName), d.map((r: { participants: number }) => r.participants), 'Participants', CHART_COLORS[4]);
      case 'complaints': case 'inquiries': return {
        type: 'doughnut', data: { labels: (d.byStatus as LabelValue[]).map(x => x.label), datasets: [{ data: (d.byStatus as LabelValue[]).map(x => x.value), backgroundColor: CHART_COLORS }] }
      };
      default: return null;
    }
  }
}
