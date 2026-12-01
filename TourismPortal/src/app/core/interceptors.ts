import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';

const isApi = (req: HttpRequest<unknown>) => req.url.startsWith(environment.apiUrl + '/api/');
const isAuthCall = (req: HttpRequest<unknown>) => /\/api\/(login|auth\/(login|refresh|register))/.test(req.url);

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  const headers: Record<string, string> = { 'X-Visitor-Id': visitorId() };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return req.clone({ setHeaders: headers });
}

/** Adds the bearer token and transparently refreshes it once on 401. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApi(req)) return next(req);
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(withToken(req, auth.accessToken)).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || isAuthCall(req) || !auth.isLoggedIn()) return throwError(() => err);
      return auth.refresh().pipe(
        switchMap(token => next(withToken(req, token))),
        catchError(refreshErr => {
          auth.clear();
          router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
          return throwError(() => refreshErr);
        }));
    }));
};

/** Shows a toast for server / network errors that components do not handle themselves. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 0) toast.error('Cannot reach the server. Please check your connection.');
      else if (err.status === 403) toast.error('You do not have permission to perform this action.');
      else if (err.status === 429) toast.error('Too many requests. Please wait a moment and try again.');
      else if (err.status >= 500) toast.error(problemMessage(err));
      return throwError(() => err);
    }));
};

/** Extracts a readable message from an RFC 7807 ProblemDetails response. */
export function problemMessage(err: unknown): string {
  const e = err as HttpErrorResponse;
  const body = e?.error;
  if (body?.errors) {
    const msgs = Object.values(body.errors as Record<string, string[]>).flat();
    if (msgs.length) return msgs.join(' ');
  }
  return body?.detail ?? body?.title ?? e?.message ?? 'Something went wrong.';
}

/** Anonymous visitor id used for unique-visitor statistics. */
export function visitorId(): string {
  try {
    let id = localStorage.getItem('rt.vid');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('rt.vid', id);
    }
    return id;
  } catch {
    return 'anonymous';
  }
}
