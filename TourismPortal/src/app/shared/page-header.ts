import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../core/i18n';

@Component({
  selector: 'app-page-header',
  imports: [RouterLink, TranslatePipe],
  template: `
    <section class="page-header">
      <div class="container">
        <h1>{{ title() }}</h1>
        @if (subtitle()) { <p class="mb-0 opacity-75">{{ subtitle() }}</p> }
        <nav aria-label="breadcrumb">
          <ol class="breadcrumb small">
            <li class="breadcrumb-item"><a routerLink="/">{{ 'nav.home' | t }}</a></li>
            @if (parent(); as p) { <li class="breadcrumb-item"><a [routerLink]="p.link">{{ p.label }}</a></li> }
            <li class="breadcrumb-item active" aria-current="page">{{ title() }}</li>
          </ol>
        </nav>
      </div>
    </section>`
})
export class PageHeaderComponent {
  title = input('');
  subtitle = input('');
  parent = input<{ label: string; link: string } | null>(null);
}
