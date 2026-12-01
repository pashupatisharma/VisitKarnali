import { Component, OnInit, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { I18nService } from './core/i18n';
import { SiteService } from './core/site.service';
import { ToastService } from './core/toast.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    <div class="toast-stack" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="toast show align-items-center border-0 mb-2" [class]="'text-bg-' + t.type" role="alert">
          <div class="d-flex">
            <div class="toast-body">{{ t.message }}</div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" aria-label="Close" (click)="toast.dismiss(t.id)"></button>
          </div>
        </div>
      }
    </div>`
})
export class App implements OnInit {
  protected toast = inject(ToastService);
  private site = inject(SiteService);
  private i18n = inject(I18nService);

  ngOnInit() {
    this.i18n.setLang(this.i18n.lang());
    this.site.init();
  }
}
