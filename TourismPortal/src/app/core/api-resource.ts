import { HttpResourceOptions, httpResource } from '@angular/common/http';
import { Signal, computed } from '@angular/core';

export interface ApiResource<T> {
  /** Current value; never throws – falls back to the default (or undefined) while loading or after an error. */
  value: Signal<T>;
  isLoading: Signal<boolean>;
  error: Signal<unknown>;
  hasValue: () => boolean;
  reload: () => void;
  set: (value: T) => void;
}

/**
 * Wrapper around httpResource whose value() is safe to read in templates even when the request failed
 * (httpResource.value() throws in the error state). Must be called in an injection context.
 */
export function apiResource<T>(url: () => string | undefined, options: HttpResourceOptions<T, unknown> & { defaultValue: NoInfer<T> }): ApiResource<T>;
export function apiResource<T>(url: () => string | undefined, options?: HttpResourceOptions<T, unknown>): ApiResource<T | undefined>;
export function apiResource<T>(url: () => string | undefined, options?: HttpResourceOptions<T, unknown> & { defaultValue?: T }): ApiResource<T | undefined> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ref = httpResource<T>(url, options as any);
  const fallback = options?.defaultValue;
  return {
    value: computed(() => (ref.hasValue() ? ref.value() : fallback)),
    isLoading: ref.isLoading,
    error: ref.error,
    hasValue: () => ref.hasValue(),
    reload: () => { ref.reload(); },
    set: (v: T | undefined) => ref.set(v as T),
  };
}
