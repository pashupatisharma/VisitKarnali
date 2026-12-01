import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { mediaUrl } from '../core/api.service';

/** Resolves API media paths ("/uploads/...") to full URLs, with a placeholder fallback. */
@Pipe({ name: 'media' })
export class MediaPipe implements PipeTransform {
  transform(path?: string | null): string {
    return mediaUrl(path);
  }
}

/** "PendingApproval" → "Pending Approval". */
@Pipe({ name: 'humanize' })
export class HumanizePipe implements PipeTransform {
  transform(value?: unknown): string {
    return String(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  }
}

/** Trusted embed URL for YouTube / Vimeo only (validated prefix). */
@Pipe({ name: 'videoEmbed' })
export class VideoEmbedPipe implements PipeTransform {
  private sanitizer = inject(DomSanitizer);
  transform(url?: string | null): SafeResourceUrl | null {
    if (!url) return null;
    const ok = /^https:\/\/(www\.youtube\.com\/embed\/|www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)[\w-]+/.test(url);
    if (ok) return this.sanitizer.bypassSecurityTrustResourceUrl(url);
    const vimeo = /^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/.exec(url);
    return vimeo ? this.sanitizer.bypassSecurityTrustResourceUrl(`https://player.vimeo.com/video/${vimeo[1]}`) : null;
  }
}

/** Formats a number as NPR currency. */
@Pipe({ name: 'npr' })
export class NprPipe implements PipeTransform {
  transform(value?: number | null): string {
    if (value === null || value === undefined) return '-';
    return 'NPR ' + value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
}

/** Strips HTML tags for previews. */
@Pipe({ name: 'plain' })
export class PlainTextPipe implements PipeTransform {
  transform(html?: string | null, max = 160): string {
    const text = (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return text.length > max ? text.slice(0, max) + '…' : text;
  }
}

/** Human-readable file size. */
@Pipe({ name: 'fileSize' })
export class FileSizePipe implements PipeTransform {
  transform(bytes?: number | null): string {
    if (!bytes) return '-';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
  }
}

export const SHARED_PIPES = [MediaPipe, HumanizePipe, VideoEmbedPipe, NprPipe, PlainTextPipe, FileSizePipe] as const;
