import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, map, shareReplay, tap } from 'rxjs';
import { apiUrl } from './api.service';
import { AuthResponse, UserInfo } from './models';

const STORAGE_KEY = 'rt.session';

interface Session {
  accessToken: string;
  refreshToken: string;
  expiresUtc: string;
  user: UserInfo;
}

export const STAFF_ROLES = ['SuperAdministrator', 'MunicipalityAdministrator', 'TourismOfficer', 'ContentManager', 'DataEntryOperator'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private session = signal<Session | null>(this.load());
  private refreshing$: Observable<string> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isLoggedIn = computed(() => !!this.session());
  readonly isStaff = computed(() => STAFF_ROLES.includes(this.user()?.role ?? ''));
  readonly isOwner = computed(() => this.user()?.role === 'HomestayOwner');
  readonly isTourist = computed(() => this.user()?.role === 'Tourist');

  get accessToken(): string | null {
    return this.session()?.accessToken ?? null;
  }

  hasPermission(code: string): boolean {
    const u = this.user();
    return !!u && (u.role === 'SuperAdministrator' || u.permissions.includes(code));
  }

  hasAnyPermission(codes: string[]): boolean {
    return codes.some(c => this.hasPermission(c));
  }

  login(username: string, password: string): Observable<UserInfo> {
    return this.http.post<AuthResponse>(apiUrl('/api/login'), { username, password }).pipe(
      tap(r => this.store(r)),
      map(r => r.user));
  }

  register(body: unknown): Observable<UserInfo> {
    return this.http.post<AuthResponse>(apiUrl('/api/auth/register'), body).pipe(
      tap(r => this.store(r)),
      map(r => r.user));
  }

  /** Single-flight token refresh shared by concurrent 401 responses. */
  refresh(): Observable<string> {
    const s = this.session();
    if (!s) throw new Error('No session');
    this.refreshing$ ??= this.http.post<AuthResponse>(apiUrl('/api/auth/refresh'), { refreshToken: s.refreshToken }).pipe(
      tap(r => this.store(r)),
      map(r => r.accessToken),
      finalize(() => (this.refreshing$ = null)),
      shareReplay(1));
    return this.refreshing$;
  }

  logout(redirect = true): void {
    const s = this.session();
    if (s) this.http.post(apiUrl('/api/auth/logout'), { refreshToken: s.refreshToken }).subscribe({ error: () => {} });
    this.clear();
    if (redirect) this.router.navigateByUrl('/');
  }

  /** Called when the refresh token is no longer valid. */
  clear(): void {
    this.session.set(null);
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  }

  updateUser(user: UserInfo): void {
    const s = this.session();
    if (!s) return;
    this.persist({ ...s, user });
  }

  /** Where to send a user after login. */
  homeUrl(): string {
    if (this.isStaff()) return '/admin';
    if (this.isOwner()) return '/owner';
    return '/account';
  }

  private store(r: AuthResponse): void {
    this.persist({ accessToken: r.accessToken, refreshToken: r.refreshToken, expiresUtc: r.refreshTokenExpiresUtc, user: r.user });
  }

  private persist(s: Session): void {
    this.session.set(s);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  }

  private load(): Session | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      return new Date(s.expiresUtc) > new Date() ? s : null;
    } catch {
      return null;
    }
  }
}
