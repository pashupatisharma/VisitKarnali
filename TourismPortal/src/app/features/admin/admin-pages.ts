import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { problemMessage } from '../../core/interceptors';
import { DashboardSummary, OwnerDashboard, Paged } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { CHART_COLORS, ChartComponent } from '../../shared/chart.component';
import { HumanizePipe, MediaPipe, NprPipe } from '../../shared/pipes';
import { EmptyStateComponent, ImageUploadComponent, PagerComponent, SpinnerComponent, StatusBadgeComponent } from '../../shared/ui';
import { CrudConfig, CrudField } from './crud-configs';

// =====================================================================================
// Administrative dashboard (Chapter 33 – Dashboard mockup)
// =====================================================================================
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, DatePipe, ChartComponent, StatusBadgeComponent, SpinnerComponent],
  template: `
    <section class="welcome">
      <div class="min-w-0">
        <div class="welcome-date"><i class="bi bi-calendar3 me-1"></i>{{ today | date: 'EEEE, d MMMM y' }}</div>
        <h1 class="welcome-title">{{ greeting() }}, {{ firstName() }} 👋</h1>
        <p class="mb-0">Here's what's happening across Karnali tourism today.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        @if (auth.hasPermission('destinations.manage')) { <a routerLink="/admin/destinations/new" class="btn btn-light"><i class="bi bi-plus-lg me-1"></i>Destination</a> }
        @if (auth.hasPermission('events.manage')) { <a routerLink="/admin/events/new" class="btn btn-light"><i class="bi bi-plus-lg me-1"></i>Event</a> }
        @if (auth.hasPermission('reports.view')) { <a routerLink="/admin/reports" class="btn btn-accent"><i class="bi bi-bar-chart-line me-1"></i>Reports</a> }
        <button class="btn btn-outline-light btn-icon" (click)="data.reload()" title="Refresh" aria-label="Refresh"><i class="bi bi-arrow-clockwise"></i></button>
      </div>
    </section>

    @if (data.isLoading() && !data.value()) { <app-spinner /> }
    @if (data.value(); as d) {
      <div class="row g-3 mb-4">
        @for (k of kpis(d); track k.label) {
          <div class="col-sm-6 col-xl-3">
            <div class="kpi" [style.--tone]="k.tone">
              <div class="d-flex justify-content-between align-items-start">
                <div>
                  <div class="kpi-label">{{ k.label }}</div>
                  <div class="kpi-value">{{ k.value }}</div>
                </div>
                <span class="kpi-icon"><i class="bi" [class]="k.icon"></i></span>
              </div>
              @if (k.sub) { <div class="kpi-sub"><i class="bi bi-graph-up-arrow me-1"></i>{{ k.sub }}</div> }
            </div>
          </div>
        }
      </div>

      <div class="admin-card p-3 p-md-4 mb-4">
        <div class="d-flex justify-content-between align-items-center mb-3">
          <div><h2 class="h6 mb-0">Pending work</h2><small class="text-body-secondary">Items waiting for your action</small></div>
          <span class="badge text-bg-warning">{{ pendingTotal(d) }} open</span>
        </div>
        <div class="row g-3">
          @for (p of pending(d); track p.label) {
            @if (!p.perm || auth.hasPermission(p.perm)) {
              <div class="col-6 col-md-4 col-xl-2">
                <a [routerLink]="p.link" [queryParams]="p.query" class="task" [class.hot]="p.value > 0">
                  <span class="task-icon"><i class="bi" [class]="p.icon"></i></span>
                  <span class="task-count">{{ p.value }}</span>
                  <span class="task-label">{{ p.label }}</span>
                </a>
              </div>
            }
          }
        </div>
      </div>

      <div class="row g-4 mb-4">
        <div class="col-lg-8">
          <div class="admin-card p-3 p-md-4 h-100">
            <div class="card-head"><div><h2 class="h6 mb-0">Bookings</h2><small>Last 12 months</small></div><span class="legend-dot" style="--c:#0e5e48">Bookings</span></div>
            <app-chart [config]="charts()!.bookings" label="Bookings per month" height="280px" />
          </div>
        </div>
        <div class="col-lg-4">
          <div class="admin-card p-3 p-md-4 h-100">
            <div class="card-head"><div><h2 class="h6 mb-0">Booking status</h2><small>All time</small></div></div>
            <app-chart [config]="charts()!.status" label="Bookings by status" height="280px" />
          </div>
        </div>
        <div class="col-lg-8">
          <div class="admin-card p-3 p-md-4 h-100">
            <div class="card-head"><div><h2 class="h6 mb-0">Unique visitors</h2><small>Last 30 days</small></div><span class="legend-dot" style="--c:#e2702a">Visitors</span></div>
            <app-chart [config]="charts()!.visitors" label="Visitors per day" height="260px" />
          </div>
        </div>
        <div class="col-lg-4">
          <div class="admin-card p-3 p-md-4 h-100">
            <div class="card-head"><div><h2 class="h6 mb-0">Destinations</h2><small>By category</small></div></div>
            <app-chart [config]="charts()!.category" label="Destinations by category" height="260px" />
          </div>
        </div>
      </div>

      <div class="row g-4">
        <div class="col-xl-5">
          <div class="admin-card h-100">
            <div class="card-head p-3 p-md-4 pb-2 pb-md-2"><div><h2 class="h6 mb-0">Recent bookings</h2><small>Latest requests</small></div><a routerLink="/admin/bookings" class="btn btn-sm btn-soft">View all</a></div>
            <div class="px-2 pb-2">
              @for (b of d.recentBookings; track b.id) {
                <div class="row-item">
                  <span class="mini-avatar">{{ b.guestName.charAt(0) }}</span>
                  <span class="min-w-0 flex-grow-1">
                    <b class="d-block text-truncate">{{ b.guestName }}</b>
                    <small class="text-body-secondary text-truncate d-block">{{ b.bookingNumber }} · {{ b.homestayName }}</small>
                  </span>
                  <span class="text-end flex-shrink-0">
                    <small class="d-block text-body-secondary">{{ b.checkIn | date: 'MMM d' }}</small>
                    <app-status [value]="b.bookingStatus" />
                  </span>
                </div>
              } @empty { <p class="small text-body-secondary px-3">No bookings yet.</p> }
            </div>
          </div>
        </div>
        <div class="col-xl-4">
          <div class="admin-card h-100">
            <div class="card-head p-3 p-md-4 pb-2 pb-md-2"><div><h2 class="h6 mb-0">Recent complaints</h2><small>Citizen feedback</small></div><a routerLink="/admin/complaints" class="btn btn-sm btn-soft">View all</a></div>
            <div class="px-2 pb-2">
              @for (c of d.recentComplaints; track c.id) {
                <a [routerLink]="['/admin/complaints', c.id]" class="row-item text-decoration-none text-body">
                  <span class="mini-avatar warn"><i class="bi bi-megaphone"></i></span>
                  <span class="min-w-0 flex-grow-1"><b class="d-block text-truncate">{{ c.title }}</b><small class="text-body-secondary">{{ c.trackingNumber }}</small></span>
                  <app-status [value]="c.status" />
                </a>
              } @empty { <p class="small text-body-secondary px-3">No complaints. 🎉</p> }
            </div>
          </div>
        </div>
        <div class="col-xl-3">
          <div class="admin-card p-3 p-md-4 h-100">
            <div class="card-head"><div><h2 class="h6 mb-0">Next 30 days</h2><small>Arrivals, departures &amp; events</small></div></div>
            <div class="timeline">
              @for (c of d.calendar.slice(0, 10); track $index) {
                <div class="tl-item" [attr.data-type]="c.type">
                  <small class="text-body-secondary">{{ c.date | date: 'EEE, MMM d' }} · {{ c.type }}</small>
                  <div class="text-truncate fw-semibold small">{{ c.title }}</div>
                </div>
              } @empty { <p class="small text-body-secondary">Nothing scheduled.</p> }
            </div>
          </div>
        </div>
      </div>
    }`
})
export class DashboardPage {
  protected auth = inject(AuthService);
  private npr = new NprPipe();
  data = apiResource<DashboardSummary>(() => apiUrl('/api/dashboard'));
  today = new Date();
  firstName = computed(() => (this.auth.user()?.fullName ?? '').split(' ')[0]);
  greeting = computed(() => { const h = this.today.getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; });

  kpis(d: DashboardSummary) {
    return [
      { label: 'Total visitors', value: d.totalVisitors.toLocaleString(), sub: `${d.visitorsToday} visitors today`, icon: 'bi-people', tone: '#2a78b5' },
      { label: 'Total bookings', value: d.totalBookings.toLocaleString(), sub: `${this.npr.transform(d.revenueThisMonth)} this month`, icon: 'bi-calendar-check', tone: '#0e5e48' },
      { label: 'Approved homestays', value: d.totalHomestays.toLocaleString(), sub: 'Verified & listed', icon: 'bi-house-heart', tone: '#e2702a' },
      { label: 'Published destinations', value: d.totalDestinations.toLocaleString(), sub: `${d.totalEvents} events`, icon: 'bi-geo-alt', tone: '#b4387a' },
    ];
  }

  pendingTotal(d: DashboardSummary) {
    return this.pending(d).filter(p => !p.perm || this.auth.hasPermission(p.perm)).reduce((n, p) => n + p.value, 0);
  }

  pending(d: DashboardSummary) {
    return [
      { label: 'Homestay approvals', icon: 'bi-house-check', value: d.pending.homestayApprovals, link: '/admin/homestays', query: { status: 'PendingApproval' }, perm: 'homestays.approve' },
      { label: 'Booking requests', icon: 'bi-calendar-plus', value: d.pending.bookingRequests, link: '/admin/bookings', query: { status: 'Pending' }, perm: 'bookings.manage' },
      { label: 'Open complaints', icon: 'bi-megaphone', value: d.pending.openComplaints, link: '/admin/complaints', query: {}, perm: 'complaints.manage' },
      { label: 'New inquiries', icon: 'bi-chat-dots', value: d.pending.newInquiries, link: '/admin/inquiries', query: { status: 'New' }, perm: 'inquiries.manage' },
      { label: 'Reviews to moderate', icon: 'bi-star', value: d.pending.pendingReviews, link: '/admin/reviews', query: { status: 'Pending' }, perm: 'reviews.moderate' },
      { label: 'Content awaiting approval', icon: 'bi-file-earmark-check', value: d.pending.contentAwaitingApproval, link: '/admin/destinations', query: { status: 'PendingApproval' }, perm: 'content.approve' },
    ];
  }

  charts = computed(() => {
    const d = this.data.value();
    return d ? { bookings: this.bookingsChart(d), status: this.statusChart(d), visitors: this.visitorsChart(d), category: this.categoryChart(d) } : null;
  });

  private bookingsChart = (d: DashboardSummary): ChartConfiguration => ({
    type: 'bar',
    data: { labels: d.bookingsLast12Months.map(p => p.period), datasets: [{ label: 'Bookings', data: d.bookingsLast12Months.map(p => p.value), backgroundColor: '#0e5e48', hoverBackgroundColor: '#e2702a', borderRadius: 8, maxBarThickness: 34 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 }, border: { display: false } } } }
  });
  private visitorsChart = (d: DashboardSummary): ChartConfiguration => ({
    type: 'line',
    data: { labels: d.visitorsLast30Days.map(p => p.period.slice(5)), datasets: [{ label: 'Visitors', data: d.visitorsLast30Days.map(p => p.value), borderColor: '#e2702a', backgroundColor: 'rgba(226,112,42,.12)', fill: true, tension: .4, pointRadius: 0, pointHoverRadius: 5, borderWidth: 2.5 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 }, border: { display: false } } } }
  });
  private statusChart = (d: DashboardSummary): ChartConfiguration => ({
    type: 'doughnut',
    data: { labels: d.bookingsByStatus.map(x => x.label), datasets: [{ data: d.bookingsByStatus.map(x => x.value), backgroundColor: CHART_COLORS, borderWidth: 3, borderColor: '#fff' }] },
    options: { cutout: '68%' } as ChartConfiguration['options']
  });
  private categoryChart = (d: DashboardSummary): ChartConfiguration => ({
    type: 'doughnut',
    data: { labels: d.destinationsByCategory.map(x => x.label), datasets: [{ data: d.destinationsByCategory.map(x => x.value), backgroundColor: CHART_COLORS, borderWidth: 3, borderColor: '#fff' }] },
    options: { cutout: '68%' } as ChartConfiguration['options']
  });
}

// =====================================================================================
// Homestay owner dashboard
// =====================================================================================
@Component({
  selector: 'app-owner-dashboard',
  imports: [RouterLink, DatePipe, NprPipe, ChartComponent, StatusBadgeComponent, SpinnerComponent],
  template: `
    <section class="welcome">
      <div class="min-w-0">
        <div class="welcome-date"><i class="bi bi-calendar3 me-1"></i>{{ today | date: 'EEEE, d MMMM y' }}</div>
        <h1 class="welcome-title">Namaste, {{ firstName() }} 🙏</h1>
        <p class="mb-0">Manage your homestay, bookings and guests in one place.</p>
      </div>
      <div class="d-flex flex-wrap gap-2">
        <a routerLink="/owner/bookings" class="btn btn-accent"><i class="bi bi-calendar-check me-1"></i>Bookings</a>
        <a routerLink="/owner/homestays/new" class="btn btn-light"><i class="bi bi-plus-lg me-1"></i>New homestay</a>
      </div>
    </section>
    @if (data.isLoading() && !data.value()) { <app-spinner /> }
    @if (data.value(); as d) {
      @if (d.homestays === 0) {
        <div class="alert alert-info d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span><i class="bi bi-house-add me-1"></i>You have not registered a homestay yet.</span>
          <a routerLink="/owner/homestays/new" class="btn btn-primary btn-sm">Register my homestay</a>
        </div>
      }
      <div class="row g-3 mb-3">
        @for (k of kpis(d); track k.label) {
          <div class="col-6 col-lg-3">
            <a class="kpi d-block text-decoration-none" [routerLink]="k.link" [style.--tone]="k.tone">
              <div class="d-flex justify-content-between align-items-start gap-2">
                <div class="min-w-0"><div class="kpi-label">{{ k.label }}</div><div class="kpi-value fs-4">{{ k.value }}</div></div>
                <span class="kpi-icon"><i class="bi" [class]="k.icon"></i></span>
              </div>
            </a>
          </div>
        }
      </div>
      <div class="row g-3">
        <div class="col-lg-7"><div class="card admin-card p-3 h-100"><h2 class="h6">Bookings – last 12 months</h2>
          <app-chart [config]="chart()!" label="Bookings per month" /></div></div>
        <div class="col-lg-5"><div class="card admin-card p-3 h-100"><h2 class="h6">Upcoming check-ins / check-outs</h2>
          @for (c of d.calendar; track $index) {
            <div class="small py-1 border-bottom"><b>{{ c.date | date: 'EEE, MMM d' }}</b> <span class="badge" [class.text-bg-success]="c.type === 'check-in'" [class.text-bg-secondary]="c.type !== 'check-in'">{{ c.type }}</span> {{ c.title }}</div>
          } @empty { <p class="small text-body-secondary">No arrivals or departures in the next 30 days.</p> }
        </div></div>
        <div class="col-12"><div class="card admin-card p-3">
          <div class="d-flex justify-content-between"><h2 class="h6">Recent booking requests</h2><a routerLink="/owner/bookings" class="small">Manage bookings</a></div>
          <div class="table-responsive"><table class="table table-sm small mb-0">
            <thead><tr><th>Booking</th><th>Guest</th><th>Room</th><th>Dates</th><th>Total</th><th>Status</th></tr></thead>
            @for (b of d.recentBookings; track b.id) {
              <tr><td>{{ b.bookingNumber }}</td><td>{{ b.guestName }}<br><span class="text-body-secondary">{{ b.contact }}</span></td><td>{{ b.roomName }}</td>
                <td>{{ b.checkIn | date: 'MMM d' }} → {{ b.checkOut | date: 'MMM d' }}</td><td>{{ b.totalAmount | npr }}</td><td><app-status [value]="b.bookingStatus" /></td></tr>
            }
          </table></div>
        </div></div>
      </div>
    }`
})
export class OwnerDashboardPage {
  private npr = new NprPipe();
  private auth = inject(AuthService);
  today = new Date();
  firstName = computed(() => (this.auth.user()?.fullName ?? '').split(' ')[0]);
  data = apiResource<OwnerDashboard>(() => apiUrl('/api/dashboard/owner'));

  kpis(d: OwnerDashboard) {
    return [
      { label: 'Pending requests', icon: 'bi-hourglass-split', tone: '#e2702a', value: d.pendingRequests, link: '/owner/bookings' },
      { label: 'Check-ins (7 days)', icon: 'bi-door-open', tone: '#0e5e48', value: d.upcomingCheckIns, link: '/owner/bookings' },
      { label: 'Guests staying now', icon: 'bi-people', tone: '#2a78b5', value: d.currentGuests, link: '/owner/bookings' },
      { label: 'Revenue this month', icon: 'bi-cash-coin', tone: '#16a34a', value: this.npr.transform(d.revenueThisMonth), link: '/owner/reports' },
      { label: 'Homestays', icon: 'bi-house-heart', tone: '#b4387a', value: d.homestays, link: '/owner/homestays' },
      { label: 'Rooms', icon: 'bi-door-closed', tone: '#7d63c7', value: d.rooms, link: '/owner/homestays' },
      { label: 'Average rating', icon: 'bi-star', tone: '#d4a017', value: d.reviewCount ? `${d.averageRating.toFixed(1)} ★ (${d.reviewCount})` : '—', link: '/owner/reviews' },
      { label: 'New inquiries', icon: 'bi-chat-dots', tone: '#0b6488', value: d.newInquiries, link: '/owner/inquiries' },
    ];
  }

  chart = computed(() => { const d = this.data.value(); return d ? this.buildChart(d) : null; });

  private buildChart = (d: OwnerDashboard): ChartConfiguration => ({
    type: 'bar',
    data: { labels: d.bookingsLast12Months.map(p => p.period), datasets: [{ label: 'Bookings', data: d.bookingsLast12Months.map(p => p.value), backgroundColor: '#0e5e48', hoverBackgroundColor: '#e2702a', borderRadius: 8, maxBarThickness: 34 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 }, border: { display: false } } } }
  });
}

// =====================================================================================
// Generic CRUD page driven by CrudConfig (route data "crud")
// =====================================================================================
type Row = Record<string, unknown> & { id: number };

@Component({
  selector: 'app-crud',
  imports: [ReactiveFormsModule, RouterLink, DatePipe, MediaPipe, NprPipe, HumanizePipe, StatusBadgeComponent, PagerComponent, SpinnerComponent, EmptyStateComponent, ImageUploadComponent],
  template: `
    @let c = crud();
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <h1 class="h4 mb-0"><i class="bi me-2" [class]="c.icon"></i>{{ c.title }}</h1>
      <div class="d-flex gap-2">
        @if (c.publicLink) { <a [routerLink]="c.publicLink" target="_blank" class="btn btn-sm btn-light"><i class="bi bi-box-arrow-up-right"></i> View on site</a> }
        <button class="btn btn-sm btn-primary" (click)="openForm(null)"><i class="bi bi-plus-lg"></i> Add new</button>
      </div>
    </div>
    @if (c.searchable) {
      <input class="form-control form-control-sm mb-3" style="max-width: 320px" placeholder="Search…" (input)="onSearch($any($event.target).value)">
    }
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive">
        <table class="table table-hover mb-0">
          <thead><tr>@for (col of c.columns; track col.key) { <th>{{ col.label }}</th> }<th></th></tr></thead>
          <tbody>
            @for (row of rows(); track row.id) {
              <tr>
                @for (col of c.columns; track col.key) {
                  <td>
                    @switch (col.type) {
                      @case ('image') { <img [src]="$any(row[col.key]) | media" width="64" height="40" class="rounded object-fit-cover" alt=""> }
                      @case ('status') { <app-status [value]="$any(row[col.key])" /> }
                      @case ('bool') { <i class="bi" [class.bi-check-circle-fill]="row[col.key]" [class.text-success]="row[col.key]" [class.bi-dash]="!row[col.key]"></i> }
                      @case ('npr') { {{ $any(row[col.key]) | npr }} }
                      @case ('date') { {{ $any(row[col.key]) | date: 'mediumDate' }} }
                      @default { {{ $any(row[col.key]) | humanize }} }
                    }
                  </td>
                }
                <td class="table-actions">
                  <button class="btn btn-sm btn-light" (click)="openForm(row)" aria-label="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-sm btn-light text-danger" (click)="remove(row)" aria-label="Delete"><i class="bi bi-trash"></i></button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!list.isLoading() && !rows().length) { <app-empty /> }
    </div>
    @if (c.paged) { <app-pager [page]="page()" [totalPages]="totalPages()" [totalCount]="totalCount()" (pageChange)="page.set($event)" /> }

    @if (form(); as f) {
      <div class="modal d-block" tabindex="-1" role="dialog" aria-modal="true" style="background: rgba(0,0,0,.45)">
        <div class="modal-dialog modal-xl modal-dialog-scrollable">
          <form class="modal-content" [formGroup]="f" (ngSubmit)="save()">
            <div class="modal-header"><h2 class="modal-title h5">{{ editingId() ? 'Edit' : 'Add' }} – {{ c.title }}</h2>
              <button type="button" class="btn-close" (click)="form.set(null)" aria-label="Close"></button></div>
            <div class="modal-body">
              <div class="row g-3">
                @for (fld of c.fields; track fld.key) {
                  <div [class]="'col-md-' + (fld.col ?? 12)">
                    @if (fld.type === 'checkbox') {
                      <div class="form-check mt-md-4"><input type="checkbox" class="form-check-input" [id]="'f-' + fld.key" [formControlName]="fld.key">
                        <label class="form-check-label" [for]="'f-' + fld.key">{{ fld.label }}</label></div>
                    } @else {
                      <label class="form-label small" [for]="'f-' + fld.key">{{ fld.label }}{{ fld.required ? ' *' : '' }}</label>
                      @switch (fld.type) {
                        @case ('textarea') { <textarea class="form-control" rows="3" [id]="'f-' + fld.key" [formControlName]="fld.key"></textarea> }
                        @case ('html') { <textarea class="form-control font-monospace small" rows="5" [id]="'f-' + fld.key" [formControlName]="fld.key" placeholder="Text or basic HTML"></textarea> }
                        @case ('number') { <input type="number" class="form-control" [id]="'f-' + fld.key" [formControlName]="fld.key"> }
                        @case ('date') { <input type="date" class="form-control" [id]="'f-' + fld.key" [formControlName]="fld.key"> }
                        @case ('datetime') { <input type="datetime-local" class="form-control" [id]="'f-' + fld.key" [formControlName]="fld.key"> }
                        @case ('select') {
                          <select class="form-select" [id]="'f-' + fld.key" [formControlName]="fld.key">
                            @for (o of fld.options; track o) { <option [value]="o">{{ o | humanize }}</option> }
                          </select>
                        }
                        @case ('image') { <app-image-upload [formControlName]="fld.key" [folder]="c.uploadFolder" /> }
                        @default { <input class="form-control" [id]="'f-' + fld.key" [formControlName]="fld.key"> }
                      }
                      @if (fld.hint) { <div class="form-text">{{ fld.hint }}</div> }
                    }
                  </div>
                }
              </div>
              @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light" (click)="form.set(null)">Cancel</button>
              <button class="btn btn-primary" [disabled]="busy()">@if (busy()) { <span class="spinner-border spinner-border-sm"></span> } Save</button>
            </div>
          </form>
        </div>
      </div>
    }`
})
export class CrudPage {
  crud = input.required<CrudConfig>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  page = signal(1);
  search = signal('');
  form = signal<FormGroup | null>(null);
  editingId = signal<number | null>(null);
  busy = signal(false);
  error = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  list = apiResource<Paged<Row> | Row[]>(() => apiUrl(this.crud().listUrl + (this.crud().paged ? toQuery({ page: this.page(), search: this.search() }) : '')));
  rows = computed<Row[]>(() => { const v = this.list.value(); return !v ? [] : Array.isArray(v) ? v : v.items; });
  totalPages = computed(() => { const v = this.list.value(); return v && !Array.isArray(v) ? v.totalPages : 0; });
  totalCount = computed(() => { const v = this.list.value(); return v && !Array.isArray(v) ? v.totalCount : 0; });

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }

  openForm(row: Row | null) {
    const controls: Record<string, FormControl> = {};
    for (const f of this.crud().fields) controls[f.key] = new FormControl(this.toFormValue(f, row ? row[f.key] : f.default), f.required ? Validators.required : null);
    this.editingId.set(row?.id ?? null);
    this.error.set('');
    this.form.set(new FormGroup(controls));
  }

  save() {
    const f = this.form()!;
    if (f.invalid) { f.markAllAsTouched(); this.error.set('Please complete the required fields.'); return; }
    const body: Record<string, unknown> = {};
    for (const fld of this.crud().fields) body[fld.key] = this.fromFormValue(fld, f.value[fld.key]);
    const id = this.editingId();
    const req = id ? this.api.put(`${this.crud().baseUrl}/${id}`, body) : this.api.post(this.crud().baseUrl, body);
    this.busy.set(true);
    req.subscribe({
      next: () => { this.toast.success('Saved.'); this.form.set(null); this.busy.set(false); this.list.reload(); },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }

  remove(row: Row) {
    if (!confirm('Delete this item?')) return;
    this.api.delete(`${this.crud().baseUrl}/${row.id}`).subscribe({
      next: () => { this.toast.success('Deleted.'); this.list.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  private toFormValue(f: CrudField, v: unknown): unknown {
    if (v === undefined || v === null) return f.type === 'checkbox' ? false : f.type === 'select' ? f.options?.[0] ?? null : null;
    if (f.type === 'numberList' && Array.isArray(v)) return v.join(', ');
    if (f.type === 'date' && typeof v === 'string') return v.slice(0, 10);
    if (f.type === 'datetime' && typeof v === 'string') return v.slice(0, 16);
    return v;
  }

  private fromFormValue(f: CrudField, v: unknown): unknown {
    if (v === '' || v === undefined) return null;
    if (f.type === 'number') return v === null ? null : Number(v);
    if (f.type === 'numberList') return String(v ?? '').split(',').map(s => parseInt(s, 10)).filter(n => !isNaN(n));
    return v;
  }
}
