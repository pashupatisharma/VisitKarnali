import { AfterViewInit, Component, ElementRef, OnDestroy, effect, input, viewChild } from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';

Chart.register(...registerables);

// Theme defaults (match the portal design system)
Chart.defaults.font.family = "'Plus Jakarta Sans', 'Mukta', system-ui, sans-serif";
Chart.defaults.font.size = 12;
Chart.defaults.color = '#667085';
Chart.defaults.borderColor = '#eef1f4';
Object.assign(Chart.defaults.plugins.tooltip, { backgroundColor: '#0f1d2b', padding: 10, cornerRadius: 10, titleFont: { weight: 'bold' }, boxPadding: 4 });

/** Validated categorical palette (works in light & dark themes). */
export const CHART_COLORS = ['#2a78b5', '#e07b39', '#3a9a6a', '#c04a7a', '#7d63c7', '#b59a2a', '#4b9fb0', '#8a8a8a'];

/** Thin Chart.js wrapper. */
@Component({
  selector: 'app-chart',
  template: `<div [style.height]="height()" class="position-relative"><canvas #canvas [attr.aria-label]="label()" role="img"></canvas></div>`
})
export class ChartComponent implements AfterViewInit, OnDestroy {
  config = input.required<ChartConfiguration>();
  height = input('260px');
  label = input('Chart');
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;

  constructor() {
    effect(() => {
      const cfg = this.config();
      if (!this.chart) return;
      if ((this.chart.config as { type?: string }).type !== cfg.type) {
        this.chart.destroy();
        this.create(cfg);
      } else {
        this.chart.data = cfg.data;
        this.chart.update();
      }
    });
  }

  ngAfterViewInit() {
    this.create(this.config());
  }

  private create(cfg: ChartConfiguration) {
    this.chart = new Chart(this.canvas().nativeElement, {
      ...cfg,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded', padding: 14 } } },
        ...cfg.options
      }
    });
  }

  ngOnDestroy() {
    this.chart?.destroy();
  }
}
