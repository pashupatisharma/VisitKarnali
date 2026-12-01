import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, apiUrl, toQuery } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { TranslatePipe } from '../../core/i18n';
import { problemMessage } from '../../core/interceptors';
import { BookingDto, ComplaintDto, Paged, UserInfo } from '../../core/models';
import { SiteService } from '../../core/site.service';
import { ToastService } from '../../core/toast.service';
import { NprPipe } from '../../shared/pipes';
import { EmptyStateComponent, PagerComponent, StarInputComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });

/** Mirrors the API password policy (Chapter 14.2). */
export function strongPassword(c: AbstractControl): ValidationErrors | null {
  const v = (c.value as string) ?? '';
  const ok = v.length >= 8 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v);
  return ok ? null : { weak: true };
}

const PASSWORD_HINT = 'At least 8 characters with upper- and lower-case letters, a digit and a special character.';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  template: `
    <div class="container py-4 py-lg-5">
      <div class="auth-card">
        <div class="auth-art d-none d-lg-flex">
          <div>
            <img [src]="site.logo()" width="52" height="52" alt="" class="object-fit-contain">
            <h2 class="display-font mt-4">Welcome to Karnali</h2>
            <p>One account for travellers, homestay hosts and municipality staff.</p>
          </div>
          <ul class="list-unstyled mb-0">
            <li><i class="bi bi-calendar-check"></i>Track your homestay bookings</li>
            <li><i class="bi bi-house-heart"></i>Manage your homestay listing</li>
            <li><i class="bi bi-shield-check"></i>Secure municipality administration</li>
          </ul>
        </div>
        <div class="auth-form">
          <div class="mb-4">
            <img [src]="site.logo()" width="48" height="48" alt="" class="d-lg-none mb-3 object-fit-contain">
            <h1 class="h3 mb-1">{{ 'nav.login' | t }}</h1>
            <p class="text-body-secondary mb-0">Sign in to continue to your dashboard</p>
          </div>
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <label class="form-label" for="u">Username or e-mail</label>
            <div class="input-icon mb-3">
              <i class="bi bi-person"></i>
              <input id="u" class="form-control form-control-lg" formControlName="username" autocomplete="username" placeholder="you@example.com">
            </div>
            <div class="d-flex justify-content-between align-items-center">
              <label class="form-label" for="p">Password</label>
              <a routerLink="/forgot-password" class="small fw-semibold text-decoration-none mb-1">Forgot password?</a>
            </div>
            <div class="input-icon mb-4">
              <i class="bi bi-lock"></i>
              <input id="p" class="form-control form-control-lg" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" placeholder="••••••••">
              <button type="button" class="eye" (click)="show.set(!show())" aria-label="Show password"><i class="bi" [class.bi-eye]="!show()" [class.bi-eye-slash]="show()"></i></button>
            </div>
            @if (error()) { <div class="alert alert-danger py-2 small">{{ error() }}</div> }
            <button class="btn btn-primary btn-lg w-100" [disabled]="busy() || form.invalid">
              @if (busy()) { <span class="spinner-border spinner-border-sm me-1"></span> } {{ 'nav.login' | t }} <i class="bi bi-arrow-right ms-1"></i>
            </button>
          </form>
          <p class="small text-center mt-4 mb-0 text-body-secondary">New here? <a routerLink="/register" class="fw-semibold">Create an account</a></p>
        </div>
      </div>
    </div>`,
  styles: `
    .auth-card { max-width: 980px; margin: 0 auto; display: grid; grid-template-columns: 1fr 1fr; background: #fff; border-radius: 26px; overflow: hidden; border: 1px solid var(--rt-line); box-shadow: var(--rt-shadow-lg); }
    .auth-art { flex-direction: column; justify-content: space-between; gap: 2rem; padding: 3rem; color: #fff; min-height: 560px;
      background: linear-gradient(160deg, rgba(10,61,48,.92), rgba(15,29,43,.75)), url('/assets/hero-karnali.jpg') 70% center / cover; }
    .auth-art h2 { color: #fff; font-size: 2.3rem; }
    .auth-art p { opacity: .8; font-size: 1.05rem; }
    .auth-art li { display: flex; align-items: center; gap: .75rem; padding: .7rem .9rem; margin-top: .6rem; border-radius: 12px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.12); backdrop-filter: blur(6px); font-weight: 500; }
    .auth-art li i { color: #ffc58f; font-size: 1.1rem; }
    .auth-form { padding: 3rem; display: flex; flex-direction: column; justify-content: center; }
    .input-icon { position: relative; }
    .input-icon > i { position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); color: #98a2b3; pointer-events: none; }
    .input-icon .form-control { padding-left: 2.7rem; font-size: 1rem; }
    .input-icon .eye { position: absolute; right: .6rem; top: 50%; transform: translateY(-50%); border: 0; background: none; color: #667085; padding: .35rem .5rem; }
    @media (max-width: 991.98px) { .auth-card { grid-template-columns: 1fr; max-width: 480px; } }
    @media (max-width: 575.98px) { .auth-form { padding: 2rem 1.5rem; } }`
})
export class LoginPage {
  returnUrl = input<string>();
  private auth = inject(AuthService);
  private router = inject(Router);
  form = inject(FormBuilder).nonNullable.group({ username: ['', Validators.required], password: ['', Validators.required] });
  busy = signal(false);
  error = signal('');
  show = signal(false);
  protected site = inject(SiteService);

  constructor() { this.site.setPage('Login'); }

  submit() {
    this.busy.set(true);
    this.error.set('');
    const { username, password } = this.form.getRawValue();
    this.auth.login(username, password).subscribe({
      next: () => this.router.navigateByUrl(this.returnUrl() && this.returnUrl()!.startsWith('/') ? this.returnUrl()! : this.auth.homeUrl()),
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  template: `
    <div class="container py-5" style="max-width: 560px">
      <div class="card admin-card p-4">
        <h1 class="h4 text-center">{{ 'nav.register' | t }}</h1>
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="btn-group w-100 my-3" role="group" aria-label="Account type">
            <input type="radio" class="btn-check" id="t1" value="Tourist" formControlName="accountType">
            <label class="btn btn-outline-primary" for="t1"><i class="bi bi-backpack2 me-1"></i>I am a tourist</label>
            <input type="radio" class="btn-check" id="t2" value="HomestayOwner" formControlName="accountType">
            <label class="btn btn-outline-primary" for="t2"><i class="bi bi-house-heart me-1"></i>I run a homestay</label>
          </div>
          <div class="row g-3">
            <div class="col-12"><label class="form-label">Full name *</label><input class="form-control" formControlName="fullName" autocomplete="name"></div>
            <div class="col-sm-6"><label class="form-label">Username *</label><input class="form-control" formControlName="username" autocomplete="username">
              <div class="form-text">Letters, digits, . _ - (3–64)</div></div>
            <div class="col-sm-6"><label class="form-label">Phone</label><input class="form-control" formControlName="phone" autocomplete="tel"></div>
            <div class="col-12"><label class="form-label">E-mail *</label><input type="email" class="form-control" formControlName="email" autocomplete="email"></div>
            <div class="col-sm-6"><label class="form-label">Password *</label><input type="password" class="form-control" formControlName="password" autocomplete="new-password"
                [class.is-invalid]="form.controls.password.touched && form.controls.password.invalid"></div>
            <div class="col-sm-6"><label class="form-label">Confirm password *</label><input type="password" class="form-control" formControlName="confirm" autocomplete="new-password"></div>
            <div class="col-12 form-text mt-1">{{ hint }}</div>
          </div>
          @if (form.value.accountType === 'HomestayOwner') {
            <div class="alert alert-info small mt-3 mb-0">After registering you can add your homestay. It is published once verified by the municipality.</div>
          }
          @if (error()) { <div class="alert alert-danger small mt-3 mb-0">{{ error() }}</div> }
          <button class="btn btn-primary w-100 mt-3" [disabled]="busy()">{{ 'nav.register' | t }}</button>
        </form>
        <p class="small text-center mt-3 mb-0">Already registered? <a routerLink="/login">{{ 'nav.login' | t }}</a></p>
      </div>
    </div>`
})
export class RegisterPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  hint = PASSWORD_HINT;
  form = inject(FormBuilder).nonNullable.group({
    accountType: [inject(ActivatedRoute).snapshot.queryParamMap.get('type') === 'owner' ? 'HomestayOwner' : 'Tourist'],
    fullName: ['', Validators.required],
    username: ['', [Validators.required, Validators.pattern(/^[a-zA-Z0-9._-]{3,64}$/)]],
    email: ['', [Validators.required, Validators.email]],
    phone: [''],
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', Validators.required]
  });
  busy = signal(false);
  error = signal('');

  constructor() { inject(SiteService).setPage('Register'); }

  submit() {
    const v = this.form.getRawValue();
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set(this.form.controls.password.invalid ? PASSWORD_HINT : 'Please fill all required fields correctly.'); return; }
    if (v.password !== v.confirm) { this.error.set('Passwords do not match.'); return; }
    this.busy.set(true);
    this.error.set('');
    const { confirm: _confirm, ...body } = v;
    this.auth.register({ ...body, phone: body.phone || null }).subscribe({
      next: () => this.router.navigateByUrl(this.auth.isOwner() ? '/owner/homestays/new' : '/account'),
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="container py-5" style="max-width: 440px">
      <div class="card admin-card p-4">
        <h1 class="h4">Forgot password</h1>
        @if (sent()) {
          <div class="alert alert-success small">If the e-mail is registered, a reset link has been sent. It is valid for 30 minutes.</div>
          <a routerLink="/login">Back to login</a>
        } @else {
          <p class="small text-body-secondary">Enter your account e-mail and we will send you a reset link.</p>
          <form [formGroup]="form" (ngSubmit)="submit()">
            <input type="email" class="form-control mb-3" formControlName="email" placeholder="E-mail" autocomplete="email">
            <button class="btn btn-primary w-100" [disabled]="form.invalid || busy()">Send reset link</button>
          </form>
        }
      </div>
    </div>`
})
export class ForgotPasswordPage {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  form = inject(FormBuilder).nonNullable.group({ email: ['', [Validators.required, Validators.email]] });
  busy = signal(false);
  sent = signal(false);

  submit() {
    this.busy.set(true);
    this.api.post('/api/auth/forgot-password', this.form.getRawValue()).subscribe({
      next: () => this.sent.set(true),
      error: e => { this.toast.error(problemMessage(e)); this.busy.set(false); }
    });
  }
}

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="container py-5" style="max-width: 440px">
      <div class="card admin-card p-4">
        <h1 class="h4">Set a new password</h1>
        @if (done()) {
          <div class="alert alert-success small">Your password has been changed. You can now log in.</div>
          <a routerLink="/login" class="btn btn-primary">Login</a>
        } @else {
          <form [formGroup]="form" (ngSubmit)="submit()">
            <input type="password" class="form-control mb-2" formControlName="newPassword" placeholder="New password" autocomplete="new-password">
            <input type="password" class="form-control mb-2" formControlName="confirm" placeholder="Confirm password" autocomplete="new-password">
            <div class="form-text mb-3">{{ hint }}</div>
            @if (error()) { <div class="alert alert-danger small">{{ error() }}</div> }
            <button class="btn btn-primary w-100" [disabled]="busy()">Change password</button>
          </form>
        }
      </div>
    </div>`
})
export class ResetPasswordPage {
  email = input<string>();
  token = input<string>();
  private api = inject(ApiService);
  hint = PASSWORD_HINT;
  form = inject(FormBuilder).nonNullable.group({ newPassword: ['', [Validators.required, strongPassword]], confirm: [''] });
  busy = signal(false);
  done = signal(false);
  error = signal('');

  submit() {
    const v = this.form.getRawValue();
    if (this.form.invalid) { this.error.set(PASSWORD_HINT); return; }
    if (v.newPassword !== v.confirm) { this.error.set('Passwords do not match.'); return; }
    if (!this.email() || !this.token()) { this.error.set('The reset link is incomplete. Please request a new one.'); return; }
    this.busy.set(true);
    this.api.post('/api/auth/reset-password', { email: this.email(), token: this.token(), newPassword: v.newPassword }).subscribe({
      next: () => this.done.set(true),
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

/** My account: profile, password, booking history, complaints. */
@Component({
  selector: 'app-account',
  imports: [ReactiveFormsModule, RouterLink, DatePipe, NprPipe, TranslatePipe, StatusBadgeComponent, PagerComponent, EmptyStateComponent, StarInputComponent],
  template: `
    <div class="container py-4">
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <h1 class="h3 mb-0">{{ 'nav.myAccount' | t }}</h1>
        @if (auth.isStaff()) { <a routerLink="/admin" class="btn btn-primary btn-sm"><i class="bi bi-speedometer2"></i> Administration</a> }
        @if (auth.isOwner()) { <a routerLink="/owner" class="btn btn-primary btn-sm"><i class="bi bi-house-gear"></i> Owner dashboard</a> }
      </div>
      <ul class="nav nav-tabs mb-3">
        @for (t of tabs; track t.key) {
          <li class="nav-item"><button class="nav-link" [class.active]="tab() === t.key" (click)="tab.set(t.key)"><i class="bi me-1" [class]="t.icon"></i>{{ t.label }}</button></li>
        }
      </ul>

      @switch (tab()) {
        @case ('bookings') {
          @for (b of bookings.value().items; track b.id) {
            <div class="card admin-card p-3 mb-2">
              <div class="d-flex justify-content-between flex-wrap gap-2">
                <div>
                  <b>{{ b.homestayName }}</b> · {{ b.roomName }}<br>
                  <small class="text-body-secondary">{{ b.bookingNumber }} · {{ b.checkIn | date: 'mediumDate' }} → {{ b.checkOut | date: 'mediumDate' }} · {{ b.numberOfGuests }} guests · {{ b.totalAmount | npr }}</small>
                  @if (b.ownerRemarks) { <div class="small mt-1"><i class="bi bi-chat-left-text"></i> {{ b.ownerRemarks }}</div> }
                </div>
                <div class="text-end">
                  <app-status [value]="b.bookingStatus" />
                  <div class="mt-2 d-flex gap-1 justify-content-end">
                    @if ((b.bookingStatus === 'Pending' || b.bookingStatus === 'Confirmed') && b.checkIn > todayIso) {
                      <button class="btn btn-sm btn-outline-danger" (click)="cancel(b)">Cancel</button>
                    }
                    @if (b.bookingStatus === 'Completed' && !reviewed().has(b.id)) {
                      <button class="btn btn-sm btn-outline-primary" (click)="reviewing.set(b.id)">{{ 'booking.review' | t }}</button>
                    }
                  </div>
                </div>
              </div>
              @if (reviewing() === b.id) {
                <div class="border-top mt-2 pt-2">
                  <app-star-input [(value)]="rating" />
                  <textarea class="form-control form-control-sm my-2" rows="2" placeholder="Your review" #rc></textarea>
                  <button class="btn btn-sm btn-primary" [disabled]="!rating()" (click)="submitReview(b, rc.value)">{{ 'common.submit' | t }}</button>
                </div>
              }
            </div>
          } @empty { <app-empty message="You have no bookings yet." /> }
          <app-pager [page]="bookings.value().page" [totalPages]="bookings.value().totalPages" [totalCount]="bookings.value().totalCount" (pageChange)="bookingPage.set($event)" />
        }
        @case ('complaints') {
          @for (c of complaints.value().items; track c.id) {
            <div class="card admin-card p-3 mb-2 d-flex flex-row justify-content-between">
              <div><b>{{ c.title }}</b><br><small class="text-body-secondary">{{ c.trackingNumber }} · {{ c.createdAt | date: 'mediumDate' }}</small>
                @if (c.resolutionDetails) { <div class="small">{{ c.resolutionDetails }}</div> }</div>
              <app-status [value]="c.status" />
            </div>
          } @empty { <app-empty message="No complaints submitted from this account." /> }
          <a routerLink="/complaints" class="btn btn-sm btn-outline-primary mt-2">{{ 'complaint.submit' | t }}</a>
        }
        @case ('profile') {
          <form class="card admin-card p-4" style="max-width: 560px" [formGroup]="profile" (ngSubmit)="saveProfile()">
            <p class="small text-body-secondary">{{ auth.user()?.username }} · {{ auth.user()?.email }} · {{ auth.user()?.roleDisplayName }}</p>
            <label class="form-label">Full name</label><input class="form-control mb-3" formControlName="fullName">
            <label class="form-label">Phone</label><input class="form-control mb-3" formControlName="phone">
            <label class="form-label">Preferred language</label>
            <select class="form-select mb-3" formControlName="preferredLanguage"><option value="en">English</option><option value="ne">नेपाली</option></select>
            <button class="btn btn-primary align-self-start">{{ 'common.save' | t }}</button>
          </form>
        }
        @case ('password') {
          <form class="card admin-card p-4" style="max-width: 460px" [formGroup]="pw" (ngSubmit)="changePassword()">
            <label class="form-label">Current password</label><input type="password" class="form-control mb-3" formControlName="currentPassword" autocomplete="current-password">
            <label class="form-label">New password</label><input type="password" class="form-control mb-1" formControlName="newPassword" autocomplete="new-password">
            <div class="form-text mb-3">{{ hint }}</div>
            <label class="form-label">Confirm new password</label><input type="password" class="form-control mb-3" formControlName="confirm" autocomplete="new-password">
            @if (pwError()) { <div class="alert alert-danger small">{{ pwError() }}</div> }
            <button class="btn btn-primary align-self-start">Change password</button>
            <p class="small text-body-secondary mt-2 mb-0">You will be signed out of all devices and need to log in again.</p>
          </form>
        }
      }
    </div>`
})
export class AccountPage {
  protected auth = inject(AuthService);
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  hint = PASSWORD_HINT;
  todayIso = new Date().toISOString().slice(0, 10);
  tabs = [
    { key: 'bookings', label: 'My bookings', icon: 'bi-calendar-check' },
    { key: 'complaints', label: 'My complaints', icon: 'bi-megaphone' },
    { key: 'profile', label: 'Profile', icon: 'bi-person' },
    { key: 'password', label: 'Password', icon: 'bi-key' },
  ];
  tab = signal(inject(ActivatedRoute).snapshot.fragment === 'password' || this.auth.user()?.mustChangePassword ? 'password' : 'bookings');
  bookingPage = signal(1);
  reviewing = signal<number | null>(null);
  rating = signal(0);
  reviewed = signal(new Set<number>());
  pwError = signal('');

  bookings = apiResource<Paged<BookingDto>>(() => this.tab() === 'bookings' ? apiUrl('/api/booking/my' + toQuery({ page: this.bookingPage() })) : undefined, { defaultValue: empty() });
  complaints = apiResource<Paged<ComplaintDto>>(() => this.tab() === 'complaints' ? apiUrl('/api/complaint/my') : undefined, { defaultValue: empty() });

  profile = this.fb.nonNullable.group({
    fullName: [this.auth.user()?.fullName ?? '', Validators.required],
    phone: [this.auth.user()?.phone ?? ''],
    preferredLanguage: [this.auth.user()?.preferredLanguage ?? 'en']
  });
  pw = this.fb.nonNullable.group({ currentPassword: ['', Validators.required], newPassword: ['', [Validators.required, strongPassword]], confirm: [''] });

  constructor() { inject(SiteService).setPage('My Account'); }

  cancel(b: BookingDto) {
    const reason = prompt('Reason for cancellation (optional):');
    if (reason === null) return;
    this.api.post(`/api/booking/${b.id}/cancel`, { reason }).subscribe({
      next: () => { this.toast.success('Booking cancelled.'); this.bookings.reload(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  submitReview(b: BookingDto, comment: string) {
    this.api.post('/api/reviews', { bookingNumber: b.bookingNumber, rating: this.rating(), comment }).subscribe({
      next: () => { this.toast.success('Thank you! Your review will appear after moderation.'); this.reviewed.update(s => new Set(s).add(b.id)); this.reviewing.set(null); this.rating.set(0); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  saveProfile() {
    this.api.put<UserInfo>('/api/auth/me', this.profile.getRawValue()).subscribe({
      next: u => { this.auth.updateUser(u); this.toast.success('Profile updated.'); },
      error: e => this.toast.error(problemMessage(e))
    });
  }

  changePassword() {
    const v = this.pw.getRawValue();
    if (this.pw.invalid) { this.pwError.set(PASSWORD_HINT); return; }
    if (v.newPassword !== v.confirm) { this.pwError.set('Passwords do not match.'); return; }
    this.api.post('/api/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword }).subscribe({
      next: () => {
        this.toast.success('Password changed. Please log in again.');
        this.auth.clear();
        this.router.navigateByUrl('/login');
      },
      error: e => this.pwError.set(problemMessage(e))
    });
  }
}
