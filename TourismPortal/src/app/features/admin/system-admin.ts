import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { problemMessage } from '../../core/interceptors';
import { AuditLogDto, BackupFileInfo, LoginHistoryDto, Paged, PermissionDto, RoleDto, SettingDto, UserListItem } from '../../core/models';
import { SiteService } from '../../core/site.service';
import { ToastService } from '../../core/toast.service';
import { FileSizePipe, HumanizePipe } from '../../shared/pipes';
import { EmptyStateComponent, ImageUploadComponent, PagerComponent, SpinnerComponent } from '../../shared/ui';
import { strongPassword } from '../public/account-pages';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });

// =====================================================================================
// User management (Module 9)
// =====================================================================================
@Component({
  selector: 'app-users',
  imports: [ReactiveFormsModule, DatePipe, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h1 class="h4 mb-0"><i class="bi bi-people me-2"></i>User Management</h1>
      <button class="btn btn-sm btn-primary" (click)="openForm(null)"><i class="bi bi-person-plus"></i> New user</button>
    </div>
    <div class="d-flex flex-wrap gap-2 mb-3">
      <input class="form-control form-control-sm" style="max-width: 240px" placeholder="Search name, username, e-mail…" (input)="onSearch($any($event.target).value)">
      <select class="form-select form-select-sm" style="max-width: 220px" (change)="role.set($any($event.target).value); page.set(1)" aria-label="Role">
        <option value="">All roles</option>@for (r of roles.value(); track r.id) { <option [value]="r.name">{{ r.displayName }}</option> }
      </select>
      <select class="form-select form-select-sm" style="max-width: 140px" (change)="active.set($any($event.target).value); page.set(1)" aria-label="Active">
        <option value="">Any status</option><option value="true">Active</option><option value="false">Inactive</option>
      </select>
    </div>
    <div class="card admin-card">
      @if (list.isLoading()) { <app-spinner /> }
      <div class="table-responsive"><table class="table table-hover mb-0 small">
        <thead><tr><th>Name</th><th>Username</th><th>E-mail / phone</th><th>Role</th><th>Status</th><th>Last login</th><th></th></tr></thead>
        <tbody>
          @for (u of list.value().items; track u.id) {
            <tr [class.opacity-50]="!u.isActive">
              <td class="fw-semibold">{{ u.fullName }}</td><td>{{ u.username }}</td><td>{{ u.email }}<br><span class="text-body-secondary">{{ u.phone }}</span></td>
              <td>{{ u.roleDisplayName }}</td>
              <td>
                <span class="badge" [class.text-bg-success]="u.isActive" [class.text-bg-secondary]="!u.isActive">{{ u.isActive ? 'Active' : 'Inactive' }}</span>
                @if (u.isLockedOut) { <span class="badge text-bg-danger ms-1">Locked</span> }
              </td>
              <td>{{ u.lastLoginAt ? (u.lastLoginAt | date: 'short') : 'never' }}</td>
              <td class="table-actions">
                <button class="btn btn-sm btn-light" (click)="openForm(u)" title="Edit"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-sm btn-light" (click)="resetPassword(u)" title="Reset password"><i class="bi bi-key"></i></button>
                @if (u.isLockedOut) { <button class="btn btn-sm btn-light" (click)="unlock(u)" title="Unlock"><i class="bi bi-unlock"></i></button> }
                <button class="btn btn-sm btn-light" (click)="toggleActive(u)" [title]="u.isActive ? 'Deactivate' : 'Activate'"><i class="bi" [class.bi-toggle-on]="u.isActive" [class.bi-toggle-off]="!u.isActive"></i></button>
                <button class="btn btn-sm btn-light text-danger" (click)="remove(u)" title="Delete"><i class="bi bi-trash"></i></button>
              </td>
            </tr>
          }
        </tbody>
      </table></div>
      @if (!list.isLoading() && !list.value().items.length) { <app-empty /> }
    </div>
    <app-pager [page]="list.value().page" [totalPages]="list.value().totalPages" [totalCount]="list.value().totalCount" (pageChange)="page.set($event)" />

    @if (form(); as f) {
      <div class="modal d-block" style="background: rgba(0,0,0,.45)" role="dialog" aria-modal="true">
        <div class="modal-dialog">
          <form class="modal-content" [formGroup]="f" (ngSubmit)="save()">
            <div class="modal-header"><h2 class="modal-title h5">{{ editing() ? 'Edit user' : 'New user' }}</h2><button type="button" class="btn-close" (click)="form.set(null)" aria-label="Close"></button></div>
            <div class="modal-body">
              <label class="form-label small">Full name *</label><input class="form-control mb-2" formControlName="fullName">
              @if (!editing()) { <label class="form-label small">Username *</label><input class="form-control mb-2" formControlName="username"> }
              <label class="form-label small">E-mail *</label><input type="email" class="form-control mb-2" formControlName="email">
              <label class="form-label small">Phone</label><input class="form-control mb-2" formControlName="phone">
              <label class="form-label small">Role *</label>
              <select class="form-select mb-2" formControlName="role">
                @for (r of assignableRoles(); track r.id) { <option [value]="r.name">{{ r.displayName }}</option> }
              </select>
              @if (editing()) {
                <div class="form-check"><input class="form-check-input" type="checkbox" id="ua" formControlName="isActive"><label class="form-check-label" for="ua">Active</label></div>
              } @else {
                <label class="form-label small">Temporary password *</label><input type="password" class="form-control" formControlName="password" autocomplete="new-password">
                <div class="form-text">The user must change it at first login.</div>
              }
              @if (error()) { <div class="alert alert-danger small mt-2 mb-0">{{ error() }}</div> }
            </div>
            <div class="modal-footer"><button type="button" class="btn btn-light" (click)="form.set(null)">Cancel</button><button class="btn btn-primary">Save</button></div>
          </form>
        </div>
      </div>
    }`
})
export class UsersPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  private fb = inject(FormBuilder);
  search = signal('');
  role = signal('');
  active = signal('');
  page = signal(1);
  form = signal<FormGroup | null>(null);
  editing = signal<UserListItem | null>(null);
  error = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  roles = apiResource<RoleDto[]>(() => apiUrl('/api/roles'), { defaultValue: [] });
  assignableRoles = computed(() => this.roles.value().filter(r => this.auth.user()?.role === 'SuperAdministrator' || !['SuperAdministrator', 'MunicipalityAdministrator'].includes(r.name)));
  list = apiResource<Paged<UserListItem>>(() => apiUrl('/api/users' + toQuery({ search: this.search(), role: this.role(), isActive: this.active(), page: this.page() })), { defaultValue: empty() });

  onSearch(v: string) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.search.set(v); this.page.set(1); }, 350);
  }

  openForm(u: UserListItem | null) {
    this.editing.set(u);
    this.error.set('');
    this.form.set(u
      ? this.fb.group({ fullName: [u.fullName, Validators.required], email: [u.email, [Validators.required, Validators.email]], phone: [u.phone ?? ''], role: [u.role], isActive: [u.isActive] })
      : this.fb.group({
        fullName: ['', Validators.required], username: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._-]{3,64}$/)]],
        email: ['', [Validators.required, Validators.email]], phone: [''], role: ['DataEntryOperator'], password: ['', [Validators.required, strongPassword]]
      }));
  }

  save() {
    const f = this.form()!;
    if (f.invalid) { f.markAllAsTouched(); this.error.set('Please check the fields. Passwords need 8+ chars with upper, lower, digit and symbol.'); return; }
    const u = this.editing();
    const v = { ...f.getRawValue(), phone: f.value.phone || null };
    const req = u ? this.api.put(`/api/users/${u.id}`, v) : this.api.post('/api/users', { ...v, mustChangePassword: true });
    req.subscribe({
      next: () => { this.toast.success('User saved.'); this.form.set(null); this.list.reload(); },
      error: e => this.error.set(problemMessage(e))
    });
  }

  resetPassword(u: UserListItem) {
    const pw = prompt(`New temporary password for ${u.username} (8+ chars, upper, lower, digit, symbol):`);
    if (!pw) return;
    this.api.post(`/api/users/${u.id}/reset-password`, { newPassword: pw, mustChangePassword: true }).subscribe({
      next: () => this.toast.success('Password reset. The user must change it at next login.'),
      error: e => this.toast.error(problemMessage(e))
    });
  }

  unlock(u: UserListItem) {
    this.api.post(`/api/users/${u.id}/unlock`).subscribe({ next: () => { this.toast.success('Account unlocked.'); this.list.reload(); }, error: e => this.toast.error(problemMessage(e)) });
  }

  toggleActive(u: UserListItem) {
    this.api.post(`/api/users/${u.id}/active`, { isActive: !u.isActive }).subscribe({ next: () => this.list.reload(), error: e => this.toast.error(problemMessage(e)) });
  }

  remove(u: UserListItem) {
    if (!confirm(`Delete user ${u.username}? This cannot be undone.`)) return;
    this.api.delete(`/api/users/${u.id}`).subscribe({ next: () => { this.toast.success('User deleted.'); this.list.reload(); }, error: e => this.toast.error(problemMessage(e)) });
  }
}

// =====================================================================================
// Roles & permissions matrix
// =====================================================================================
@Component({
  selector: 'app-roles',
  imports: [SpinnerComponent],
  template: `
    <h1 class="h4 mb-1"><i class="bi bi-shield-lock me-2"></i>Roles &amp; Permissions</h1>
    <p class="small text-body-secondary">Super Administrator always has every permission. Homestay Owners and Tourists are scoped to their own records. Users must log in again after a change.</p>
    @if (roles.isLoading()) { <app-spinner /> }
    <div class="card admin-card">
      <div class="table-responsive"><table class="table table-sm table-bordered mb-0 small align-middle">
        <thead class="table-light">
          <tr><th>Module</th><th>Permission</th>
            @for (r of editableRoles(); track r.id) { <th class="text-center">{{ r.displayName }}<br><span class="fw-normal text-body-secondary">{{ r.userCount }} users</span></th> }
          </tr>
        </thead>
        <tbody>
          @for (p of permissions.value(); track p.id) {
            <tr>
              <td class="text-body-secondary">{{ p.module }}</td><td>{{ p.name }}<br><code class="small">{{ p.code }}</code></td>
              @for (r of editableRoles(); track r.id) {
                <td class="text-center"><input type="checkbox" class="form-check-input" [checked]="has(r.id, p.code)" (change)="toggle(r.id, p.code)" [attr.aria-label]="r.displayName + ' ' + p.name"></td>
              }
            </tr>
          }
        </tbody>
        <tfoot><tr><td colspan="2"></td>
          @for (r of editableRoles(); track r.id) {
            <td class="text-center"><button class="btn btn-sm" [class.btn-primary]="dirty().has(r.id)" [class.btn-light]="!dirty().has(r.id)" [disabled]="!dirty().has(r.id)" (click)="save(r)">Save</button></td>
          }
        </tr></tfoot>
      </table></div>
    </div>`
})
export class RolesPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  roles = apiResource<RoleDto[]>(() => apiUrl('/api/roles'), { defaultValue: [] });
  permissions = apiResource<PermissionDto[]>(() => apiUrl('/api/permissions'), { defaultValue: [] });
  editableRoles = computed(() => this.roles.value().filter(r => r.name !== 'SuperAdministrator'));
  matrix = signal(new Map<number, Set<string>>());
  dirty = signal(new Set<number>());

  constructor() {
    effect(() => this.matrix.set(new Map(this.roles.value().map(r => [r.id, new Set(r.permissions)]))));
  }

  has(roleId: number, code: string) { return this.matrix().get(roleId)?.has(code) ?? false; }

  toggle(roleId: number, code: string) {
    const m = new Map(this.matrix());
    const s = new Set(m.get(roleId) ?? []);
    if (s.has(code)) s.delete(code); else s.add(code);
    m.set(roleId, s);
    this.matrix.set(m);
    this.dirty.update(d => new Set(d).add(roleId));
  }

  save(r: RoleDto) {
    this.api.put(`/api/roles/${r.id}/permissions`, { permissions: [...(this.matrix().get(r.id) ?? [])] }).subscribe({
      next: () => { this.toast.success(`${r.displayName} permissions saved.`); this.dirty.update(d => { const n = new Set(d); n.delete(r.id); return n; }); this.roles.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

// =====================================================================================
// Audit trail & login history
// =====================================================================================
@Component({
  selector: 'app-audit',
  imports: [DatePipe, PagerComponent, SpinnerComponent],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-journal-text me-2"></i>Audit Trail</h1>
    <ul class="nav nav-tabs mb-3">
      <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'audit'" (click)="tab.set('audit')">Data changes</button></li>
      <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'logins'" (click)="tab.set('logins')">Login history</button></li>
    </ul>
    <div class="d-flex flex-wrap gap-2 mb-3">
      @if (tab() === 'audit') {
        <select class="form-select form-select-sm" style="max-width: 200px" (change)="entity.set($any($event.target).value); page.set(1)" aria-label="Entity">
          <option value="">All entities</option>@for (e of entities; track e) { <option [value]="e">{{ e }}</option> }
        </select>
      } @else {
        <input class="form-control form-control-sm" style="max-width: 220px" placeholder="Username or IP" (change)="search.set($any($event.target).value); page.set(1)">
        <select class="form-select form-select-sm" style="max-width: 150px" (change)="success.set($any($event.target).value); page.set(1)" aria-label="Result">
          <option value="">All attempts</option><option value="true">Successful</option><option value="false">Failed</option>
        </select>
      }
      <input type="date" class="form-control form-control-sm" style="max-width: 160px" (change)="from.set($any($event.target).value)" aria-label="From">
      <input type="date" class="form-control form-control-sm" style="max-width: 160px" (change)="to.set($any($event.target).value)" aria-label="To">
    </div>
    <div class="card admin-card">
      @if (tab() === 'audit') {
        @if (audit.isLoading()) { <app-spinner /> }
        <div class="table-responsive"><table class="table table-sm mb-0 small">
          <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Changes</th><th>IP</th></tr></thead>
          @for (a of audit.value().items; track a.id) {
            <tr><td class="text-nowrap">{{ a.timestampUtc | date: 'short' }}</td><td>{{ a.username ?? 'system' }}</td>
              <td><span class="badge" [class.text-bg-success]="a.action === 'Create'" [class.text-bg-primary]="a.action === 'Update'" [class.text-bg-danger]="a.action === 'Delete'">{{ a.action }}</span></td>
              <td>{{ a.entityName }} #{{ a.entityId }}</td>
              <td><code class="small text-wrap d-block changes">{{ a.changes }}</code></td><td>{{ a.ipAddress }}</td></tr>
          }
        </table></div>
        <app-pager [page]="audit.value().page" [totalPages]="audit.value().totalPages" [totalCount]="audit.value().totalCount" (pageChange)="page.set($event)" />
      } @else {
        @if (logins.isLoading()) { <app-spinner /> }
        <div class="table-responsive"><table class="table table-sm mb-0 small">
          <thead><tr><th>Time</th><th>Username</th><th>Result</th><th>Reason</th><th>IP</th><th>Browser</th></tr></thead>
          @for (l of logins.value().items; track l.id) {
            <tr [class.table-danger]="!l.success"><td class="text-nowrap">{{ l.timestampUtc | date: 'short' }}</td><td>{{ l.username }}</td>
              <td>{{ l.success ? 'Success' : 'Failed' }}</td><td>{{ l.failureReason }}</td><td>{{ l.ipAddress }}</td><td class="text-truncate" style="max-width: 280px">{{ l.userAgent }}</td></tr>
          }
        </table></div>
        <app-pager [page]="logins.value().page" [totalPages]="logins.value().totalPages" [totalCount]="logins.value().totalCount" (pageChange)="page.set($event)" />
      }
    </div>`,
  styles: `.changes { max-width: 520px; max-height: 80px; overflow: auto; }`
})
export class AuditPage {
  entities = ['TourismDestination', 'Homestay', 'Room', 'Booking', 'Review', 'Event', 'ContentPost', 'GalleryItem', 'Complaint', 'Inquiry', 'User', 'TourismPackage', 'Banner'];
  tab = signal<'audit' | 'logins'>('audit');
  entity = signal('');
  search = signal('');
  success = signal('');
  from = signal('');
  to = signal('');
  page = signal(1);
  audit = apiResource<Paged<AuditLogDto>>(() => this.tab() === 'audit'
    ? apiUrl('/api/security/audit-logs' + toQuery({ entityName: this.entity(), from: this.from(), to: this.to(), page: this.page(), pageSize: 50 })) : undefined, { defaultValue: empty() });
  logins = apiResource<Paged<LoginHistoryDto>>(() => this.tab() === 'logins'
    ? apiUrl('/api/security/login-history' + toQuery({ search: this.search(), success: this.success(), from: this.from(), to: this.to(), page: this.page(), pageSize: 50 })) : undefined, { defaultValue: empty() });
}

// =====================================================================================
// Site settings
// =====================================================================================
@Component({
  selector: 'app-settings',
  imports: [HumanizePipe, SpinnerComponent, ImageUploadComponent, FormsModule],
  template: `
    <h1 class="h4 mb-3"><i class="bi bi-gear me-2"></i>Settings</h1>
    @if (settings.isLoading()) { <app-spinner /> }
    @for (g of groups(); track g.name) {
      <div class="card admin-card p-3 mb-3">
        <h2 class="h6">{{ g.name }}</h2>
        <div class="row g-2">
          @for (s of g.items; track s.key) {
            <div class="col-md-6">
              <label class="form-label small mb-0" [for]="s.key">{{ s.key.split('.')[1] | humanize }} @if (s.isPublic) { <span class="badge text-bg-light">public</span> }</label>
              @if (s.key === 'Site.Logo') {
                <app-image-upload folder="branding" [ngModel]="values()[s.key] || null" (ngModelChange)="set(s.key, $event ?? '')" />
              } @else {
                <input class="form-control form-control-sm" [id]="s.key" [value]="values()[s.key] ?? ''" (input)="set(s.key, $any($event.target).value)">
              }
            </div>
          }
        </div>
      </div>
    }
    <button class="btn btn-primary" [disabled]="!changed().size" (click)="save()">Save changes</button>`
})
export class SettingsPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private site = inject(SiteService);
  settings = apiResource<SettingDto[]>(() => apiUrl('/api/settings'), { defaultValue: [] });
  values = signal<Record<string, string>>({});
  changed = signal(new Set<string>());
  groups = computed(() => {
    const map = new Map<string, SettingDto[]>();
    for (const s of this.settings.value()) map.set(s.group, [...(map.get(s.group) ?? []), s]);
    return [...map.entries()].map(([name, items]) => ({ name, items }));
  });

  constructor() {
    effect(() => this.values.set(Object.fromEntries(this.settings.value().map(s => [s.key, s.value ?? '']))));
  }

  set(key: string, value: string) {
    this.values.update(v => ({ ...v, [key]: value }));
    this.changed.update(c => new Set(c).add(key));
  }

  save() {
    const values = Object.fromEntries([...this.changed()].map(k => [k, this.values()[k] || null]));
    this.api.put('/api/settings', { values }).subscribe({
      next: () => { this.toast.success('Settings saved.'); this.changed.set(new Set()); this.site.patch(values); },
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

// =====================================================================================
// Backups (Chapter 15 – daily differential, weekly full, monthly archive)
// =====================================================================================
@Component({
  selector: 'app-backups',
  imports: [DatePipe, FileSizePipe, EmptyStateComponent],
  template: `
    <h1 class="h4 mb-1"><i class="bi bi-database-check me-2"></i>Database Backups</h1>
    <p class="small text-body-secondary">Scheduled backups run automatically when enabled on the server (daily differential, weekly full, monthly archive). Each backup is verified after it is written.</p>
    <div class="d-flex gap-2 mb-3">
      <button class="btn btn-sm btn-primary" [disabled]="running()" (click)="run('Full')">@if (running()) { <span class="spinner-border spinner-border-sm"></span> } Run full backup</button>
      <button class="btn btn-sm btn-outline-primary" [disabled]="running()" (click)="run('Differential')">Run differential backup</button>
    </div>
    <div class="card admin-card">
      <div class="table-responsive"><table class="table table-sm mb-0">
        <thead><tr><th>File</th><th>Type</th><th>Size</th><th>Created</th></tr></thead>
        @for (b of backups.value(); track b.fileName) {
          <tr><td class="font-monospace small">{{ b.fileName }}</td><td>{{ b.kind }}</td><td>{{ b.sizeBytes | fileSize }}</td><td>{{ b.createdUtc | date: 'medium' }}</td></tr>
        }
      </table></div>
      @if (!backups.value().length) { <app-empty message="No backups found in the configured backup folder." /> }
    </div>`
})
export class BackupsPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  running = signal(false);
  backups = apiResource<BackupFileInfo[]>(() => apiUrl('/api/system/backups'), { defaultValue: [] });

  run(kind: string) {
    this.running.set(true);
    this.api.post<BackupFileInfo>('/api/system/backups', {}, { kind }).subscribe({
      next: b => { this.toast.success(`Backup created: ${b.fileName}`); this.running.set(false); this.backups.reload(); },
      error: e => { this.toast.error(problemMessage(e)); this.running.set(false); }
    });
  }
}
