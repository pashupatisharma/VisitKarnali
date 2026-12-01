import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

/** Builds an absolute API URL. */
export function apiUrl(path: string): string {
  return environment.apiUrl + path;
}

/** Turns an object into a query string, dropping empty values. */
export function toQuery(params?: QueryParams): string {
  if (!params) return '';
  const parts = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? '?' + parts.join('&') : '';
}

/**
 * Converts empty strings to null (recursively) so optional fields validated with
 * [EmailAddress]/[Phone] on the API are treated as "not provided" instead of invalid.
 */
export function emptyToNull<T>(value: T): T {
  if (value === '') return null as T;
  if (Array.isArray(value)) return value.map(emptyToNull) as T;
  if (value && typeof value === 'object' && !(value instanceof FormData) && !(value instanceof Blob))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, emptyToNull(v)])) as T;
  return value;
}

/** Resolves media URLs returned by the API (relative "/uploads/..." or absolute). */
export function mediaUrl(path?: string | null): string {
  if (!path) return 'assets/placeholder.svg';
  return /^https?:\/\//i.test(path) ? path : environment.apiUrl + path;
}

/** Thin typed wrapper over HttpClient for write operations (reads mostly use httpResource). */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  get<T>(path: string, params?: QueryParams): Observable<T> {
    return this.http.get<T>(apiUrl(path), { params: this.params(params) });
  }

  post<T>(path: string, body: unknown = {}, params?: QueryParams): Observable<T> {
    return this.http.post<T>(apiUrl(path), emptyToNull(body), { params: this.params(params) });
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<T>(apiUrl(path), emptyToNull(body));
  }

  delete<T = void>(path: string): Observable<T> {
    return this.http.delete<T>(apiUrl(path));
  }

  upload<T>(path: string, form: FormData, params?: QueryParams): Observable<T> {
    return this.http.post<T>(apiUrl(path), form, { params: this.params(params) });
  }

  /** Downloads a file (e.g. CSV report / attachment) and triggers a browser save. */
  download(path: string, fallbackName: string, params?: QueryParams): void {
    this.http.get(apiUrl(path), { params: this.params(params), responseType: 'blob', observe: 'response' }).subscribe(res => {
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
      const name = match ? decodeURIComponent(match[1]) : fallbackName;
      const url = URL.createObjectURL(res.body!);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  private params(p?: QueryParams): HttpParams {
    let hp = new HttpParams();
    if (p) for (const [k, v] of Object.entries(p)) if (v !== null && v !== undefined && v !== '') hp = hp.set(k, String(v));
    return hp;
  }
}
