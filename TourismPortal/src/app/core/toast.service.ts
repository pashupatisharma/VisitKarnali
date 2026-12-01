import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  type: 'success' | 'danger' | 'info' | 'warning';
  message: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  readonly toasts = signal<Toast[]>([]);

  success(message: string) { this.show('success', message); }
  error(message: string) { this.show('danger', message, 7000); }
  info(message: string) { this.show('info', message); }
  warning(message: string) { this.show('warning', message); }

  dismiss(id: number) {
    this.toasts.update(t => t.filter(x => x.id !== id));
  }

  private show(type: Toast['type'], message: string, ms = 4000) {
    const id = ++this.seq;
    this.toasts.update(t => [...t, { id, type, message }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}
