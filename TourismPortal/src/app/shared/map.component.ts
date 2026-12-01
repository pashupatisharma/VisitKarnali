import { AfterViewInit, Component, ElementRef, OnDestroy, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { mediaUrl } from '../core/api.service';

export interface MapPoint {
  lat: number;
  lng: number;
  title: string;
  type?: 'destination' | 'homestay' | 'event' | 'self' | string;
  link?: string;
  image?: string;
  subtitle?: string;
}

const ICONS: Record<string, { icon: string; color: string }> = {
  destination: { icon: 'bi-geo-alt-fill', color: '#0f5132' },
  homestay: { icon: 'bi-house-heart-fill', color: '#b45309' },
  event: { icon: 'bi-calendar-event-fill', color: '#6f42c1' },
  self: { icon: 'bi-record-circle-fill', color: '#0d6efd' }
};

const escape = (s?: string) => (s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** GIS map using Leaflet + OpenStreetMap tiles (Annexure C: Google Maps / OpenStreetMap). */
@Component({
  selector: 'app-map',
  template: `<div #host class="rounded border map-host" [style.height]="height()"></div>`,
  styles: `.map-host { width: 100%; z-index: 0; }`
})
export class MapComponent implements AfterViewInit, OnDestroy {
  points = input<MapPoint[]>([]);
  center = input<[number, number]>([27.5, 83.68]);
  zoom = input(12);
  height = input('400px');
  /** Emits the clicked coordinate (used by forms to pick a location). */
  pick = output<{ lat: number; lng: number }>();
  /** Enables click-to-pick mode. */
  pickable = input(false);

  private host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private map?: L.Map;
  private layer = L.layerGroup();

  constructor() {
    effect(() => this.render(this.points()));
  }

  ngAfterViewInit() {
    this.map = L.map(this.host().nativeElement, { scrollWheelZoom: false }).setView(this.center(), this.zoom());
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(this.map);
    this.layer.addTo(this.map);
    this.map.on('click', (e: L.LeafletMouseEvent) => {
      if (this.pickable()) this.pick.emit({ lat: +e.latlng.lat.toFixed(7), lng: +e.latlng.lng.toFixed(7) });
    });
    this.render(this.points());
    // Leaflet needs a size recalculation when rendered inside tabs/collapsed containers
    setTimeout(() => this.map?.invalidateSize(), 200);
  }

  ngOnDestroy() {
    this.map?.remove();
  }

  private render(points: MapPoint[]) {
    if (!this.map) return;
    this.layer.clearLayers();
    const valid = points.filter(p => p.lat != null && p.lng != null);
    for (const p of valid) {
      const style = ICONS[p.type ?? 'destination'] ?? ICONS['destination'];
      const icon = L.divIcon({
        className: 'map-pin',
        html: `<i class="bi ${style.icon}" style="color:${style.color};font-size:1.9rem;text-shadow:0 1px 2px #fff"></i>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28]
      });
      const img = p.image ? `<img src="${escape(mediaUrl(p.image))}" alt="" style="width:180px;height:100px;object-fit:cover;border-radius:4px" class="mb-1"><br>` : '';
      const title = p.link ? `<a href="${escape(p.link)}"><b>${escape(p.title)}</b></a>` : `<b>${escape(p.title)}</b>`;
      const directions = `<br><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/directions?route=%3B${p.lat}%2C${p.lng}">Directions</a>`;
      L.marker([p.lat, p.lng], { icon, title: p.title })
        .bindPopup(`${img}${title}${p.subtitle ? '<br><small>' + escape(p.subtitle) + '</small>' : ''}${p.type === 'self' ? '' : directions}`)
        .addTo(this.layer);
    }
    if (valid.length > 1) this.map.fitBounds(L.latLngBounds(valid.map(p => [p.lat, p.lng] as [number, number])), { padding: [30, 30], maxZoom: 15 });
    else if (valid.length === 1) this.map.setView([valid[0].lat, valid[0].lng], Math.max(this.zoom(), 14));
  }
}
