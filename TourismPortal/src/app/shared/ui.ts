import { Component, computed, forwardRef, inject, input, model, output, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { problemMessage } from '../core/interceptors';
import { TranslatePipe } from '../core/i18n';
import { UploadResult } from '../core/models';
import { ToastService } from '../core/toast.service';
import { HumanizePipe, MediaPipe } from './pipes';

/** Pagination control. */
@Component({
  selector: 'app-pager',
  imports: [TranslatePipe],
  template: `
    @if (totalPages() > 1) {
      <nav class="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2" aria-label="Pagination">
        <small class="text-body-secondary">{{ totalCount() }} items · page {{ page() }} / {{ totalPages() }}</small>
        <ul class="pagination pagination-sm mb-0">
          <li class="page-item" [class.disabled]="page() <= 1">
            <button class="page-link" (click)="go(page() - 1)">{{ 'common.previous' | t }}</button>
          </li>
          @for (p of pages(); track p) {
            <li class="page-item" [class.active]="p === page()"><button class="page-link" (click)="go(p)">{{ p }}</button></li>
          }
          <li class="page-item" [class.disabled]="page() >= totalPages()">
            <button class="page-link" (click)="go(page() + 1)">{{ 'common.next' | t }}</button>
          </li>
        </ul>
      </nav>
    }`
})
export class PagerComponent {
  page = input(1);
  totalPages = input(0);
  totalCount = input(0);
  pageChange = output<number>();

  pages = computed(() => {
    const total = this.totalPages();
    const start = Math.max(1, Math.min(this.page() - 2, total - 4));
    return Array.from({ length: Math.min(5, total) }, (_, i) => start + i);
  });

  go(p: number) {
    if (p >= 1 && p <= this.totalPages() && p !== this.page()) this.pageChange.emit(p);
  }
}

/** Read-only star rating. */
@Component({
  selector: 'app-stars',
  template: `
    <span class="text-warning text-nowrap" [attr.aria-label]="value() + ' out of 5'">
      @for (s of [1, 2, 3, 4, 5]; track s) {
        <i class="bi" [class.bi-star-fill]="value() >= s" [class.bi-star-half]="value() >= s - 0.5 && value() < s" [class.bi-star]="value() < s - 0.5"></i>
      }
    </span>
    @if (count() !== null) { <small class="text-body-secondary ms-1">({{ count() }})</small> }`
})
export class StarsComponent {
  value = input(0);
  count = input<number | null>(null);
}

/** Clickable star input (1–5) – two-way bindable via [(value)]. */
@Component({
  selector: 'app-star-input',
  template: `
    <span class="fs-3 text-warning star-input" role="radiogroup">
      @for (s of [1, 2, 3, 4, 5]; track s) {
        <i class="bi" role="radio" [attr.aria-checked]="value() === s" tabindex="0"
           [class.bi-star-fill]="(hover() || value()) >= s" [class.bi-star]="(hover() || value()) < s"
           (mouseenter)="hover.set(s)" (mouseleave)="hover.set(0)" (click)="value.set(s)" (keydown.enter)="value.set(s)"></i>
      }
    </span>`,
  styles: `.star-input i { cursor: pointer; padding-right: .15rem; }`
})
export class StarInputComponent {
  value = model(0);
  hover = signal(0);
}

const STATUS_COLORS: Record<string, string> = {
  Published: 'success', Approved: 'success', Confirmed: 'success', Completed: 'secondary', Resolved: 'success', Closed: 'secondary',
  Paid: 'success', Replied: 'info', Available: 'success', Active: 'success',
  PendingApproval: 'warning', Pending: 'warning', Submitted: 'warning', New: 'warning', UnderReview: 'info', Draft: 'secondary',
  Assigned: 'primary', InProgress: 'primary', CheckedIn: 'primary', PartiallyPaid: 'info', ReturnedForClarification: 'warning',
  Rejected: 'danger', Cancelled: 'danger', Suspended: 'danger', Archived: 'dark', Unpaid: 'light', Unavailable: 'danger', Refunded: 'dark',
  Critical: 'danger', High: 'warning', Medium: 'info', Low: 'light'
};

@Component({
  selector: 'app-status',
  imports: [HumanizePipe],
  template: `<span class="badge" [class]="'text-bg-' + color()">{{ value() | humanize }}</span>`
})
export class StatusBadgeComponent {
  value = input<string | null | undefined>('');
  color = computed(() => STATUS_COLORS[this.value() ?? ''] ?? 'secondary');
}

@Component({
  selector: 'app-spinner',
  imports: [TranslatePipe],
  template: `<div class="text-center py-5 text-body-secondary"><div class="spinner-border spinner-border-sm me-2"></div>{{ 'common.loading' | t }}</div>`
})
export class SpinnerComponent {}

@Component({
  selector: 'app-empty',
  imports: [TranslatePipe],
  template: `<div class="text-center py-5 text-body-secondary"><i class="bi bi-inbox fs-1 d-block mb-2"></i>{{ message() || ('common.noResults' | t) }}</div>`
})
export class EmptyStateComponent {
  message = input('');
}

/** Image upload field (works with reactive forms): uploads to /api/uploads/image and stores the URL. */
@Component({
  selector: 'app-image-upload',
  imports: [MediaPipe],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ImageUploadComponent), multi: true }],
  template: `
    <div class="d-flex gap-3 align-items-start">
      <div class="upload-preview border rounded bg-body-tertiary d-flex align-items-center justify-content-center overflow-hidden">
        @if (url()) { <img [src]="url() | media" alt="Preview" class="w-100 h-100 object-fit-cover"> }
        @else { <i class="bi bi-image fs-2 text-body-secondary"></i> }
      </div>
      <div class="flex-grow-1">
        <input type="file" class="form-control form-control-sm" accept="image/jpeg,image/png,image/webp,image/gif"
               [disabled]="disabled() || uploading()" (change)="onFile($event)">
        <div class="form-text">JPG, PNG, WEBP or GIF · max 5 MB</div>
        @if (uploading()) { <div class="small text-primary"><span class="spinner-border spinner-border-sm"></span> Uploading…</div> }
        @if (url()) { <button type="button" class="btn btn-link btn-sm text-danger p-0" (click)="clear()">Remove image</button> }
      </div>
    </div>`,
  styles: `.upload-preview { width: 120px; height: 80px; flex-shrink: 0; }`
})
export class ImageUploadComponent implements ControlValueAccessor {
  folder = input('images');
  private api = inject(ApiService);
  private toast = inject(ToastService);
  url = signal<string | null>(null);
  uploading = signal(false);
  disabled = signal(false);
  private onChange: (v: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(v: string | null): void { this.url.set(v || null); }
  registerOnChange(fn: (v: string | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(d: boolean): void { this.disabled.set(d); }

  onFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    this.uploading.set(true);
    this.api.upload<UploadResult>('/api/uploads/image', form, { folder: this.folder() }).subscribe({
      next: r => { this.url.set(r.url); this.onChange(r.url); this.onTouched(); this.uploading.set(false); },
      error: err => { this.toast.error(problemMessage(err)); this.uploading.set(false); input.value = ''; }
    });
  }

  clear() {
    this.url.set(null);
    this.onChange(null);
  }
}

export const SHARED_UI = [PagerComponent, StarsComponent, StarInputComponent, StatusBadgeComponent, SpinnerComponent, EmptyStateComponent, ImageUploadComponent] as const;
