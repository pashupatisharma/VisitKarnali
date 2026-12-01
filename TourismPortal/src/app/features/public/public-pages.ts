import { apiResource } from '../../core/api-resource';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, apiUrl, mediaUrl, toQuery } from '../../core/api.service';
import { BilingualPipe, I18nService, TranslatePipe } from '../../core/i18n';
import { problemMessage } from '../../core/interceptors';
import {
  AlbumDto, BannerDto, ComplaintDto, DestinationListItem, DownloadDto, EventListItem, GalleryItemDto, HomestayListItem,
  LocalProductDto, Paged, PostDetail, PostListItem, PublicStats, SearchResultItem
} from '../../core/models';
import { SiteService } from '../../core/site.service';
import { ToastService } from '../../core/toast.service';
import { MapComponent } from '../../shared/map.component';
import { PageHeaderComponent } from '../../shared/page-header';
import { FileSizePipe, HumanizePipe, MediaPipe, NprPipe, PlainTextPipe, VideoEmbedPipe } from '../../shared/pipes';
import { EmptyStateComponent, PagerComponent, SpinnerComponent, StarInputComponent, StarsComponent, StatusBadgeComponent } from '../../shared/ui';

const empty = <T>(): Paged<T> => ({ items: [], page: 1, pageSize: 0, totalCount: 0, totalPages: 0 });

// =====================================================================================
// Home page (Chapter 7 layout)
// =====================================================================================
@Component({
  selector: 'app-home',
  imports: [RouterLink, DatePipe, TranslatePipe, BilingualPipe, MediaPipe, NprPipe, VideoEmbedPipe, StarsComponent, ReactiveFormsModule],
  template: `
    <!-- Hero -->
    <section class="hero">
      @for (img of heroImages(); track img; let i = $index) {
        <div class="hero-bg" [class.active]="i === bannerIndex() % heroImages().length" [style.background-image]="'url(' + img + ')'"></div>
      }
      <div class="hero-overlay"></div>
      @if (!banners.value().length) {
        <a class="hero-credit" href="https://commons.wikimedia.org/wiki/File:Rara_lake_and_kanjirowa.jpg" target="_blank" rel="noopener">Rara Lake, Mugu · Photo: Nirojsedhai, CC BY-SA 4.0</a>
      }
      <div class="container hero-content">
        <div class="row">
          <div class="col-lg-9 col-xl-8">
            <span class="hero-eyebrow"><i class="bi bi-stars"></i>{{ 'home.eyebrow' | t }}</span>
            <h1 class="hero-title">{{ heroTitle() }}</h1>
            <p class="hero-lead">{{ heroSubtitle() }}</p>
            <form class="hero-search" (ngSubmit)="search()" [formGroup]="searchForm" role="search">
              <i class="bi bi-search ms-3 text-body-secondary"></i>
              <input class="form-control border-0 shadow-none" formControlName="q" [placeholder]="'home.searchPlaceholder' | t" aria-label="Search">
              <button class="btn btn-accent px-4" type="submit">{{ 'common.search' | t }}</button>
            </form>
            <div class="hero-chips">
              <a routerLink="/religious-sites"><i class="bi bi-brightness-alt-high"></i>{{ 'nav.religiousSites' | t }}</a>
              <a routerLink="/historical-sites"><i class="bi bi-bank"></i>{{ 'nav.historicalSites' | t }}</a>
              <a routerLink="/homestays"><i class="bi bi-house-heart"></i>{{ 'nav.homestays' | t }}</a>
              <a routerLink="/events"><i class="bi bi-calendar-event"></i>{{ 'nav.events' | t }}</a>
              <a routerLink="/map"><i class="bi bi-map"></i>{{ 'nav.map' | t }}</a>
            </div>
          </div>
        </div>
        @if (banners.value().length > 1) {
          <div class="hero-dots">
            @for (b of banners.value(); track b.id; let i = $index) {
              <button [class.active]="i === bannerIndex()" (click)="bannerIndex.set(i)" [attr.aria-label]="'Slide ' + (i + 1)"></button>
            }
          </div>
        }
      </div>
    </section>

    <!-- Statistics -->
    @if (stats.value(); as s) {
      <section class="container stats-wrap">
        <div class="stats-card">
          @for (st of statItems(s); track st.key) {
            <div class="stat">
              <span class="stat-icon"><i class="bi" [class]="st.icon"></i></span>
              <div>
                <div class="stat-value">{{ st.value.toLocaleString() }}</div>
                <div class="stat-label">{{ st.key | t }}</div>
              </div>
            </div>
          }
        </div>
      </section>
    }

    <!-- Featured destinations (bento) -->
    <section class="container section">
      <div class="section-head">
        <div>
          <span class="eyebrow">{{ 'nav.destinations' | t }}</span>
          <h2 class="section-title mt-2">{{ 'home.featuredDestinations' | t }}</h2>
          <p>{{ 'home.destinationsLead' | t }}</p>
        </div>
        <a routerLink="/destinations" class="link-arrow">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
      </div>
      <div class="bento">
        @for (d of destinations.value().items; track d.id) {
          <a class="dest-card" [routerLink]="['/destinations', d.slug]">
            <img [src]="d.coverImage | media" [alt]="d.nameEnglish" loading="lazy">
            <span class="dest-chip">{{ d.category }}</span>
            <div class="dest-body">
              <h3>{{ d.nameEnglish | bi: d.nameNepali }}</h3>
              <p>{{ d.shortDescription }}</p>
              <span class="dest-meta"><i class="bi bi-geo-alt"></i>{{ d.address || 'Karnali' }}<i class="bi bi-arrow-up-right ms-auto dest-go"></i></span>
            </div>
          </a>
        }
      </div>
    </section>

    <!-- Why Karnali -->
    <section class="why section">
      <div class="container">
        <div class="text-center mb-5">
          <span class="eyebrow">{{ 'home.whyEyebrow' | t }}</span>
          <h2 class="section-title mt-2 mb-0">{{ 'home.whyTitle' | t }}</h2>
        </div>
        <div class="row g-4">
          @for (w of why; track w.key) {
            <div class="col-sm-6 col-lg-3">
              <div class="why-card">
                <span class="why-icon" [style.--tone]="w.tone"><i class="bi" [class]="w.icon"></i></span>
                <h3>{{ w.key | t }}</h3>
                <p>{{ w.key + 'Text' | t }}</p>
              </div>
            </div>
          }
        </div>
      </div>
    </section>

    <!-- Featured homestays -->
    <section class="container section">
      <div class="section-head">
        <div>
          <span class="eyebrow">{{ 'nav.homestays' | t }}</span>
          <h2 class="section-title mt-2">{{ 'home.featuredHomestays' | t }}</h2>
          <p>{{ 'home.homestaysLead' | t }}</p>
        </div>
        <a routerLink="/homestays" class="link-arrow">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
      </div>
      <div class="row g-4">
        @for (h of homestays.value().items; track h.id) {
          <div class="col-md-6 col-lg-4">
            <div class="card-tile stay-card">
              <div class="stay-media">
                <img [src]="h.coverImage | media" class="card-img-top" [alt]="h.propertyName" loading="lazy">
                <span class="stay-verified"><i class="bi bi-patch-check-fill"></i>{{ 'home.verified' | t }}</span>
                @if (h.averageRating) { <span class="stay-rating"><i class="bi bi-star-fill"></i>{{ h.averageRating.toFixed(1) }}</span> }
              </div>
              <div class="card-body p-4">
                <h3 class="h5 mb-1">{{ h.propertyName | bi: h.propertyNameNepali }}</h3>
                <p class="small text-body-secondary mb-3"><i class="bi bi-geo-alt me-1"></i>{{ h.address }}</p>
                <div class="d-flex justify-content-between align-items-center pt-3 border-top">
                  @if (h.minPrice) {
                    <span><small class="text-body-secondary">{{ 'home.from' | t }}</small> <b class="fs-5 text-primary">{{ h.minPrice | npr }}</b><small class="text-body-secondary">/{{ 'common.perNight' | t }}</small></span>
                  } @else { <app-stars [value]="h.averageRating" [count]="h.reviewCount" /> }
                  <a [routerLink]="['/homestays', h.slug]" class="btn btn-sm btn-soft stretched-link">{{ 'hs.bookNow' | t }}</a>
                </div>
              </div>
            </div>
          </div>
        }
      </div>
    </section>

    <!-- Events -->
    <section class="events-band section">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ 'nav.festivals' | t }}</span>
            <h2 class="section-title mt-2 text-white">{{ 'home.upcomingEvents' | t }}</h2>
            <p class="text-white-50">{{ 'home.eventsLead' | t }}</p>
          </div>
          <a routerLink="/events" class="link-arrow text-white">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
        </div>
        <div class="row g-4">
          @for (e of events.value().items; track e.id) {
            <div class="col-md-4">
              <a class="event-card" [routerLink]="['/events', e.slug]">
                <div class="event-date">
                  <span class="d">{{ e.startDate | date: 'dd' }}</span>
                  <span class="m">{{ e.startDate | date: 'MMM' }}</span>
                  <span class="y">{{ e.startDate | date: 'yyyy' }}</span>
                </div>
                <div class="min-w-0">
                  <span class="badge text-bg-warning mb-2">{{ e.eventType }}</span>
                  <h3>{{ e.eventName | bi: e.eventNameNepali }}</h3>
                  @if (e.venue) { <small><i class="bi bi-geo-alt me-1"></i>{{ e.venue }}</small> }
                </div>
              </a>
            </div>
          } @empty {
            <div class="col-12"><div class="event-empty"><i class="bi bi-calendar2-heart fs-2 d-block mb-2"></i>No upcoming events at the moment.</div></div>
          }
        </div>
      </div>
    </section>

    <!-- Local cuisine -->
    @if (products.value().length) {
      <section class="container section">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ 'nav.travelInfo' | t }}</span>
            <h2 class="section-title mt-2">{{ 'home.localCuisine' | t }}</h2>
          </div>
          <a routerLink="/travel-info" fragment="cuisine" class="link-arrow">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
        </div>
        <div class="row g-4">
          @for (p of products.value().slice(0, 4); track p.id) {
            <div class="col-6 col-lg-3">
              <div class="card-tile">
                <img [src]="p.image | media" class="card-img-top" [alt]="p.nameEnglish" loading="lazy">
                <div class="card-body">
                  <span class="badge text-bg-light">{{ p.type }}</span>
                  <h3 class="h6 mt-2 mb-0">{{ p.nameEnglish | bi: p.nameNepali }}</h3>
                </div>
              </div>
            </div>
          }
        </div>
      </section>
    }

    <!-- Gallery -->
    @if (photos.value().items.length || videos.value().items.length) {
      <section class="container section pt-0">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ 'nav.gallery' | t }}</span>
            <h2 class="section-title mt-2">{{ 'home.photoGallery' | t }}</h2>
            <p>{{ 'home.galleryLead' | t }}</p>
          </div>
          <a routerLink="/gallery" class="link-arrow">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
        </div>
        <div class="photo-grid">
          @for (g of photos.value().items; track g.id) {
            <a routerLink="/gallery" class="photo">
              <img [src]="(g.thumbnailPath || g.filePath) | media" [alt]="g.caption ?? 'Photo'" loading="lazy">
              <span><i class="bi bi-arrows-fullscreen"></i>{{ g.caption | bi: g.captionNepali }}</span>
            </a>
          }
        </div>
        @if (videos.value().items.length) {
          <div class="row g-4 mt-2">
            @for (v of videos.value().items; track v.id) {
              <div class="col-md-6">
                <div class="video-card">
                  @if (v.videoUrl | videoEmbed; as src) {
                    <div class="ratio ratio-16x9"><iframe [src]="src" [title]="v.caption ?? 'Video'" allowfullscreen loading="lazy"></iframe></div>
                  } @else if (v.filePath) {
                    <video class="w-100 d-block" controls preload="metadata" [src]="v.filePath | media"></video>
                  }
                  <p class="m-0 p-3 fw-semibold"><i class="bi bi-play-circle me-2 text-accent"></i>{{ v.caption | bi: v.captionNepali }}</p>
                </div>
              </div>
            }
          </div>
        }
      </section>
    }

    <!-- News -->
    @if (news.value().items.length) {
      <section class="container section pt-0">
        <div class="section-head">
          <div>
            <span class="eyebrow">{{ 'nav.news' | t }}</span>
            <h2 class="section-title mt-2">{{ 'home.latestNews' | t }}</h2>
          </div>
          <a routerLink="/news" class="link-arrow">{{ 'common.viewAll' | t }} <i class="bi bi-arrow-right"></i></a>
        </div>
        <div class="row g-4">
          @for (n of news.value().items; track n.id) {
            <div class="col-md-6 col-lg-3">
              <a class="news-card" [routerLink]="['/news', n.slug]">
                <span class="news-type">{{ n.postType }}</span>
                <h3>{{ n.title | bi: n.titleNepali }}</h3>
                @if (n.summary) { <p>{{ n.summary }}</p> }
                <small><i class="bi bi-calendar3 me-1"></i>{{ n.publishedAt | date: 'mediumDate' }}</small>
              </a>
            </div>
          }
        </div>
      </section>
    }

    <!-- Owner CTA -->
    <section class="container section pt-0">
      <div class="owner-cta">
        <div class="row align-items-center g-4">
          <div class="col-lg-7">
            <span class="eyebrow">{{ 'home.ownerEyebrow' | t }}</span>
            <h2 class="section-title mt-2 mb-2">{{ 'home.ownerTitle' | t }}</h2>
            <p class="text-body-secondary mb-0">{{ 'home.ownerText' | t }}</p>
          </div>
          <div class="col-lg-5 text-lg-end">
            <a routerLink="/register" [queryParams]="{ type: 'owner' }" class="btn btn-primary btn-lg"><i class="bi bi-house-add me-2"></i>{{ 'home.ownerBtn' | t }}</a>
          </div>
        </div>
      </div>
    </section>`,
  styles: `
    .section { padding: 5rem 0; }
    @media (max-width: 767.98px) { .section { padding: 3.25rem 0; } }

    /* Hero */
    .hero { position: relative; min-height: min(88vh, 760px); display: flex; align-items: center; overflow: hidden; background: #0b2e25; color: #fff; }
    .hero-bg { position: absolute; inset: 0; background-size: cover; background-position: center; opacity: 0; transform: scale(1.06); transition: opacity 1.2s ease, transform 8s ease-out; }
    .hero-bg.active { opacity: 1; transform: scale(1); }
    .hero-overlay { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8,28,22,.88) 0%, rgba(8,28,22,.6) 45%, rgba(8,28,22,.1) 100%), linear-gradient(0deg, rgba(8,28,22,.55), transparent 40%); }
    .hero-content { position: relative; z-index: 1; padding-top: 4rem; padding-bottom: 7rem; }
    .hero-eyebrow { display: inline-flex; align-items: center; gap: .5rem; padding: .4rem .95rem; border-radius: 999px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); backdrop-filter: blur(8px); font-size: .82rem; font-weight: 600; letter-spacing: .03em; }
    .hero-eyebrow i { color: #ffc58f; }
    .hero-title { font-family: var(--rt-font-display); font-weight: 400; letter-spacing: 0; color: #fff; font-size: clamp(2.5rem, 1.5rem + 4vw, 4.6rem); line-height: 1.05; margin: 1.25rem 0 1rem; text-wrap: balance; }
    .hero-lead { font-size: clamp(1.05rem, 1rem + .4vw, 1.3rem); color: rgba(255,255,255,.85); max-width: 600px; margin-bottom: 2rem; }
    .hero-search { display: flex; align-items: center; gap: .25rem; background: #fff; border-radius: 16px; padding: .4rem; max-width: 620px; box-shadow: 0 25px 50px -12px rgba(0,0,0,.45); }
    .hero-search input { font-size: 1.02rem; padding: .7rem .6rem; }
    .hero-search .btn { border-radius: 12px; padding-top: .7rem; padding-bottom: .7rem; }
    .hero-chips { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: 1.4rem; }
    .hero-chips a { display: inline-flex; align-items: center; gap: .45rem; color: #fff; text-decoration: none; font-size: .86rem; font-weight: 600; padding: .45rem .9rem; border-radius: 999px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.2); backdrop-filter: blur(6px); transition: background .2s, transform .2s; }
    .hero-chips a:hover { background: rgba(255,255,255,.22); transform: translateY(-2px); }
    .hero-credit { position: absolute; right: .75rem; bottom: .5rem; z-index: 2; font-size: .7rem; color: rgba(255,255,255,.6); text-decoration: none; }
    .hero-credit:hover { color: #fff; }
    .hero-dots { position: absolute; bottom: 6rem; right: 1rem; display: flex; gap: .5rem; }
    .hero-dots button { width: 10px; height: 10px; border-radius: 999px; border: 0; padding: 0; background: rgba(255,255,255,.45); transition: width .3s, background .3s; }
    .hero-dots button.active { width: 28px; background: #fff; }

    /* Stats */
    .stats-wrap { position: relative; z-index: 2; margin-top: -4.5rem; }
    .stats-card { background: #fff; border-radius: 22px; box-shadow: var(--rt-shadow-lg); border: 1px solid var(--rt-line); display: grid; grid-template-columns: repeat(6, 1fr); padding: 1.6rem 1rem; }
    .stat { display: flex; align-items: center; gap: .85rem; padding: .4rem 1rem; border-right: 1px solid var(--rt-line); }
    .stat:last-child { border-right: 0; }
    .stat-icon { width: 46px; height: 46px; border-radius: 14px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; font-size: 1.25rem; background: var(--rt-accent-soft); color: var(--rt-accent); }
    .stat:nth-child(even) .stat-icon { background: var(--rt-primary-soft); color: var(--rt-primary); }
    .stat-value { font-size: 1.55rem; font-weight: 800; color: var(--rt-ink); line-height: 1.1; }
    .stat-label { font-size: .78rem; color: var(--rt-muted); font-weight: 500; }
    @media (max-width: 1199.98px) { .stats-card { grid-template-columns: repeat(3, 1fr); row-gap: 1rem; } .stat:nth-child(3n) { border-right: 0; } }
    @media (max-width: 575.98px) { .stats-card { grid-template-columns: repeat(2, 1fr); padding: 1.1rem .5rem; } .stat { border-right: 0; padding: .4rem .6rem; } .stat-icon { width: 38px; height: 38px; font-size: 1rem; } .stat-value { font-size: 1.25rem; } }

    /* Destinations bento */
    .bento { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 230px; gap: 1.25rem; }
    .bento .dest-card:first-child { grid-column: span 2; grid-row: span 2; }
    .bento .dest-card:first-child h3 { font-size: 1.9rem; }
    .bento .dest-card:not(:first-child) .dest-body p { display: none; }
    .bento .dest-card:not(:first-child) .dest-body h3 { font-size: 1.15rem; line-height: 1.25; }
    @media (max-width: 991.98px) { .bento { grid-template-columns: repeat(2, 1fr); } .bento .dest-card:first-child { grid-row: span 1; } }
    @media (max-width: 575.98px) { .bento { grid-template-columns: 1fr; grid-auto-rows: 260px; } .bento .dest-card:first-child { grid-column: span 1; } }
    .dest-card { position: relative; border-radius: 20px; overflow: hidden; display: block; color: #fff; text-decoration: none; background: #1d3b33; box-shadow: var(--rt-shadow-sm); }
    .dest-card img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transition: transform .7s ease; }
    .dest-card::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 35%, rgba(5,20,15,.85)); }
    .dest-card:hover img { transform: scale(1.07); }
    .dest-chip { position: absolute; top: 1rem; left: 1rem; z-index: 1; font-size: .75rem; font-weight: 700; padding: .35rem .75rem; border-radius: 999px; background: rgba(255,255,255,.92); color: var(--rt-ink); }
    .dest-body { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; padding: 1.25rem 1.35rem; }
    .dest-body h3 { font-family: var(--rt-font-display); font-weight: 400; letter-spacing: 0; color: #fff; font-size: 1.35rem; margin: 0 0 .25rem; }
    .dest-body p { font-size: .88rem; opacity: .85; margin: 0 0 .5rem; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .dest-meta { display: flex; align-items: center; gap: .35rem; font-size: .8rem; opacity: .85; }
    .dest-go { width: 34px; height: 34px; border-radius: 50%; background: rgba(255,255,255,.18); display: inline-flex; align-items: center; justify-content: center; transition: background .25s, transform .25s; }
    .dest-card:hover .dest-go { background: var(--rt-accent); transform: rotate(45deg); }

    /* Why */
    .why { background: linear-gradient(180deg, #f2f6f3, #fbfbf9); }
    .why-card { background: #fff; border-radius: 20px; padding: 2rem 1.6rem; height: 100%; border: 1px solid var(--rt-line); transition: transform .25s, box-shadow .25s; }
    .why-card:hover { transform: translateY(-4px); box-shadow: var(--rt-shadow); }
    .why-icon { width: 58px; height: 58px; border-radius: 16px; display: inline-flex; align-items: center; justify-content: center; font-size: 1.5rem; color: var(--tone); background: color-mix(in srgb, var(--tone) 12%, white); margin-bottom: 1.25rem; }
    .why-card h3 { font-size: 1.1rem; margin-bottom: .5rem; }
    .why-card p { color: var(--rt-muted); margin: 0; font-size: .92rem; }

    /* Homestays */
    .stay-media { position: relative; overflow: hidden; }
    .stay-card .card-img-top { height: 230px; }
    .stay-verified { position: absolute; top: 1rem; left: 1rem; font-size: .75rem; font-weight: 700; padding: .35rem .7rem; border-radius: 999px; background: rgba(255,255,255,.95); color: var(--rt-primary); display: inline-flex; gap: .3rem; align-items: center; }
    .stay-rating { position: absolute; top: 1rem; right: 1rem; font-size: .8rem; font-weight: 700; padding: .35rem .65rem; border-radius: 999px; background: var(--rt-ink); color: #fff; display: inline-flex; gap: .3rem; align-items: center; }
    .stay-rating i { color: var(--rt-gold); }

    /* Events band */
    .events-band { background: radial-gradient(800px 360px at 100% 0%, rgba(226,112,42,.28), transparent 60%), linear-gradient(135deg, #0a3d30, #0f1d2b); }
    .event-card { display: flex; gap: 1.1rem; align-items: center; padding: 1.25rem; border-radius: 18px; text-decoration: none; color: #fff; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); height: 100%; transition: background .2s, transform .2s; }
    .event-card:hover { background: rgba(255,255,255,.12); transform: translateY(-3px); color: #fff; }
    .event-card h3 { font-size: 1.05rem; color: #fff; margin: 0 0 .3rem; }
    .event-card small { color: rgba(255,255,255,.65); }
    .event-date { width: 76px; flex-shrink: 0; text-align: center; border-radius: 14px; background: linear-gradient(160deg, var(--rt-accent), #c2410c); padding: .6rem .3rem; line-height: 1.1; box-shadow: 0 10px 24px -10px rgba(226,112,42,.9); }
    .event-date .d { display: block; font-size: 1.8rem; font-weight: 800; }
    .event-date .m { display: block; text-transform: uppercase; font-size: .78rem; font-weight: 700; letter-spacing: .08em; }
    .event-date .y { display: block; font-size: .7rem; opacity: .8; }
    .event-empty { text-align: center; color: rgba(255,255,255,.6); padding: 2.5rem; border: 1px dashed rgba(255,255,255,.2); border-radius: 18px; }

    /* Gallery */
    .photo-grid { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 190px; gap: 1rem; }
    .photo-grid .photo:nth-child(1) { grid-column: span 2; grid-row: span 2; }
    .photo-grid .photo:nth-child(6) { grid-column: span 2; }
    @media (max-width: 767.98px) { .photo-grid { grid-template-columns: repeat(2, 1fr); grid-auto-rows: 150px; } .photo-grid .photo:nth-child(6) { grid-column: span 1; } }
    .photo { position: relative; border-radius: 16px; overflow: hidden; display: block; background: #e9ecef; }
    .photo img { width: 100%; height: 100%; object-fit: cover; transition: transform .6s ease; }
    .photo span { position: absolute; inset: auto 0 0 0; padding: .75rem 1rem; color: #fff; font-size: .85rem; font-weight: 600; background: linear-gradient(0deg, rgba(0,0,0,.7), transparent); opacity: 0; transition: opacity .3s; display: flex; gap: .5rem; align-items: center; }
    .photo:hover img { transform: scale(1.06); }
    .photo:hover span { opacity: 1; }
    .video-card { border-radius: 18px; overflow: hidden; background: #fff; border: 1px solid var(--rt-line); box-shadow: var(--rt-shadow-sm); }

    /* News */
    .news-card { display: flex; flex-direction: column; height: 100%; padding: 1.5rem; border-radius: 18px; background: #fff; border: 1px solid var(--rt-line); text-decoration: none; color: inherit; transition: transform .2s, box-shadow .2s, border-color .2s; }
    .news-card:hover { transform: translateY(-3px); box-shadow: var(--rt-shadow); border-color: transparent; }
    .news-type { align-self: flex-start; font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--rt-accent); background: var(--rt-accent-soft); padding: .3rem .6rem; border-radius: 6px; margin-bottom: .9rem; }
    .news-card h3 { font-size: 1.02rem; line-height: 1.4; margin-bottom: .5rem; color: var(--rt-ink); }
    .news-card p { font-size: .88rem; color: var(--rt-muted); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .news-card small { margin-top: auto; color: var(--rt-muted); }

    /* Owner CTA */
    .owner-cta { border-radius: 26px; padding: 3rem; background: radial-gradient(500px 220px at 100% 100%, rgba(226,112,42,.16), transparent 70%), linear-gradient(120deg, var(--rt-primary-soft), #fff7ef); border: 1px solid var(--rt-line); }
    @media (max-width: 575.98px) { .owner-cta { padding: 2rem 1.5rem; } }`
})
export class HomePage implements OnInit {
  private router = inject(Router);
  private site = inject(SiteService);
  private i18n = inject(I18nService);
  private destroyRef = inject(DestroyRef);
  searchForm = inject(FormBuilder).nonNullable.group({ q: '' });
  bannerIndex = signal(0);

  banners = apiResource<BannerDto[]>(() => apiUrl('/api/banners'), { defaultValue: [] });
  stats = apiResource<PublicStats>(() => apiUrl('/api/tourism/stats'));
  destinations = apiResource<Paged<DestinationListItem>>(() => apiUrl('/api/tourism/destination?pageSize=5&sort=popular'), { defaultValue: empty() });
  homestays = apiResource<Paged<HomestayListItem>>(() => apiUrl('/api/homestay/list?pageSize=3'), { defaultValue: empty() });
  events = apiResource<Paged<EventListItem>>(() => apiUrl('/api/event?pageSize=3'), { defaultValue: empty() });
  products = apiResource<LocalProductDto[]>(() => apiUrl('/api/tourism/products'), { defaultValue: [] });
  photos = apiResource<Paged<GalleryItemDto>>(() => apiUrl('/api/gallery/photos?pageSize=8'), { defaultValue: empty() });
  videos = apiResource<Paged<GalleryItemDto>>(() => apiUrl('/api/gallery/videos?pageSize=2'), { defaultValue: empty() });
  news = apiResource<Paged<PostListItem>>(() => apiUrl('/api/content?pageSize=4'), { defaultValue: empty() });

  private banner = computed(() => this.banners.value()[this.bannerIndex()] as BannerDto | undefined);
  heroImages = computed(() => {
    const imgs = this.banners.value().filter(b => !!b.image).map(b => mediaUrl(b.image));
    return imgs.length ? imgs : ['assets/hero-karnali.jpg'];
  });
  why = [
    { key: 'why.heritage', icon: 'bi-brightness-alt-high', tone: '#e2702a' },
    { key: 'why.homestay', icon: 'bi-house-heart', tone: '#0e5e48' },
    { key: 'why.culture', icon: 'bi-balloon-heart', tone: '#b4387a' },
    { key: 'why.nature', icon: 'bi-tree', tone: '#2a78b5' },
  ];
  heroTitle = computed(() => this.banner() ? this.i18n.pick(this.banner()!.title, this.banner()!.titleNepali) : this.i18n.t('home.heroTitle'));
  heroSubtitle = computed(() => this.banner()?.subtitle || this.i18n.t('home.heroSubtitle'));

  ngOnInit() {
    this.site.setPage('');
    const timer = setInterval(() => {
      const n = this.banners.value().length;
      if (n > 1) this.bannerIndex.update(i => (i + 1) % n);
    }, 7000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  statItems(s: PublicStats) {
    return [
      { key: 'stats.destinations', value: s.destinations, icon: 'bi-geo-alt' },
      { key: 'stats.homestays', value: s.homestays, icon: 'bi-house-heart' },
      { key: 'stats.rooms', value: s.rooms, icon: 'bi-door-open' },
      { key: 'stats.events', value: s.upcomingEvents, icon: 'bi-calendar-event' },
      { key: 'stats.visitors', value: s.visitorsThisYear, icon: 'bi-people' },
      { key: 'stats.guests', value: s.guestsHosted, icon: 'bi-emoji-smile' },
    ];
  }

  search() {
    const q = this.searchForm.value.q?.trim();
    if (q) this.router.navigate(['/search'], { queryParams: { q } });
  }
}

// =====================================================================================
// Search results
// =====================================================================================
const SEARCH_LINKS: Record<string, string> = {
  destination: '/destinations', homestay: '/homestays', event: '/events', package: '/packages'
};

@Component({
  selector: 'app-search',
  imports: [RouterLink, ReactiveFormsModule, TranslatePipe, BilingualPipe, MediaPipe, HumanizePipe, PageHeaderComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'common.search' | t" />
    <div class="container">
      <form class="mb-4" [formGroup]="form" (ngSubmit)="submit()">
        <div class="input-group">
          <input class="form-control" formControlName="q" [placeholder]="'home.searchPlaceholder' | t" aria-label="Search">
          <button class="btn btn-primary"><i class="bi bi-search"></i> {{ 'common.search' | t }}</button>
        </div>
      </form>
      @if (results.isLoading()) { <app-spinner /> }
      @else if (q() && q()!.length >= 2) {
        <p class="text-body-secondary">{{ results.value().length }} results for “{{ q() }}”</p>
        <div class="list-group">
          @for (r of results.value(); track r.type + r.id) {
            <a class="list-group-item list-group-item-action d-flex gap-3 align-items-center" [routerLink]="link(r)">
              <img [src]="r.image | media" alt="" width="80" height="56" class="rounded object-fit-cover flex-shrink-0">
              <span class="min-w-0">
                <span class="badge text-bg-light">{{ r.type | humanize }}</span>
                <span class="d-block fw-semibold">{{ r.title | bi: r.titleNepali }}</span>
                <small class="text-body-secondary text-truncate d-block">{{ r.summary }}</small>
              </span>
            </a>
          } @empty { <app-empty /> }
        </div>
      }
    </div>`
})
export class SearchPage {
  q = input<string>();
  private router = inject(Router);
  form = inject(FormBuilder).nonNullable.group({ q: '' });
  results = apiResource<SearchResultItem[]>(() => {
    const q = this.q()?.trim();
    return q && q.length >= 2 ? apiUrl('/api/search' + toQuery({ q, limit: 10 })) : undefined;
  }, { defaultValue: [] });

  constructor() {
    effect(() => this.form.setValue({ q: this.q() ?? '' }));
    inject(SiteService).setPage('Search');
  }

  submit() {
    this.router.navigate(['/search'], { queryParams: { q: this.form.value.q } });
  }

  link(r: SearchResultItem): unknown[] {
    const base = SEARCH_LINKS[r.type];
    return base ? [base, r.slug ?? r.id] : ['/news', r.slug ?? r.id];
  }
}

// =====================================================================================
// Photo gallery with albums + lightbox
// =====================================================================================
@Component({
  selector: 'app-gallery',
  imports: [TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, PagerComponent, SpinnerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'home.photoGallery' | t" />
    <div class="container">
      <div class="d-flex flex-wrap gap-2 mb-4">
        <button class="btn btn-sm" [class.btn-primary]="!albumId()" [class.btn-outline-primary]="albumId()" (click)="selectAlbum(null)">{{ 'common.all' | t }}</button>
        @for (a of albums.value(); track a.id) {
          <button class="btn btn-sm" [class.btn-primary]="albumId() === a.id" [class.btn-outline-primary]="albumId() !== a.id" (click)="selectAlbum(a.id)">
            {{ a.name | bi: a.nameNepali }} <span class="badge text-bg-light">{{ a.photoCount }}</span>
          </button>
        }
      </div>
      @if (photos.isLoading()) { <app-spinner /> }
      <div class="row g-2">
        @for (p of photos.value().items; track p.id; let i = $index) {
          <div class="col-6 col-md-4 col-lg-3">
            <figure class="mb-0 cursor-pointer" (click)="lightbox.set(i)">
              <img [src]="(p.thumbnailPath || p.filePath) | media" class="w-100 rounded thumb" [alt]="p.caption ?? 'Photo'" loading="lazy">
              @if (p.caption) { <figcaption class="small text-body-secondary mt-1 text-truncate">{{ p.caption | bi: p.captionNepali }}</figcaption> }
            </figure>
          </div>
        } @empty { @if (!photos.isLoading()) { <app-empty /> } }
      </div>
      <app-pager [page]="photos.value().page" [totalPages]="photos.value().totalPages" [totalCount]="photos.value().totalCount" (pageChange)="page.set($event)" />
    </div>

    @if (lightbox() !== null) {
      @let p = photos.value().items[lightbox()!];
      <div class="lightbox d-flex align-items-center justify-content-center" (click)="lightbox.set(null)" role="dialog" aria-modal="true">
        <button class="btn btn-link text-white fs-1 position-absolute start-0" (click)="step(-1, $event)" aria-label="Previous"><i class="bi bi-chevron-left"></i></button>
        <figure class="text-center text-white mb-0" (click)="$event.stopPropagation()">
          <img [src]="p.filePath | media" [alt]="p.caption ?? ''" class="img-fluid rounded lightbox-img">
          <figcaption class="mt-2">{{ p.caption | bi: p.captionNepali }}</figcaption>
        </figure>
        <button class="btn btn-link text-white fs-1 position-absolute end-0" (click)="step(1, $event)" aria-label="Next"><i class="bi bi-chevron-right"></i></button>
        <button class="btn-close btn-close-white position-absolute top-0 end-0 m-3" aria-label="Close"></button>
      </div>
    }`,
  styles: `
    .thumb { height: 200px; object-fit: cover; }
    .lightbox { position: fixed; inset: 0; background: rgba(0,0,0,.9); z-index: 2000; }
    .lightbox-img { max-height: 82vh; }`
})
export class GalleryPage {
  albumId = signal<number | null>(null);
  page = signal(1);
  lightbox = signal<number | null>(null);
  albums = apiResource<AlbumDto[]>(() => apiUrl('/api/gallery/albums'), { defaultValue: [] });
  photos = apiResource<Paged<GalleryItemDto>>(() => apiUrl('/api/gallery/photos' + toQuery({ albumId: this.albumId(), page: this.page(), pageSize: 24 })), { defaultValue: empty() });

  constructor() { inject(SiteService).setPage('Photo Gallery'); }

  selectAlbum(id: number | null) {
    this.albumId.set(id);
    this.page.set(1);
  }

  step(delta: number, e: Event) {
    e.stopPropagation();
    const n = this.photos.value().items.length;
    this.lightbox.update(i => ((i ?? 0) + delta + n) % n);
  }
}

@Component({
  selector: 'app-videos',
  imports: [TranslatePipe, BilingualPipe, MediaPipe, VideoEmbedPipe, PageHeaderComponent, PagerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'nav.videos' | t" />
    <div class="container">
      <div class="row g-4">
        @for (v of videos.value().items; track v.id) {
          <div class="col-md-6 col-lg-4">
            <div class="card card-tile">
              @if (v.videoUrl | videoEmbed; as src) {
                <div class="ratio ratio-16x9"><iframe [src]="src" [title]="v.caption ?? 'Video'" allowfullscreen loading="lazy"></iframe></div>
              } @else if (v.filePath) {
                <video class="w-100" controls preload="metadata" [src]="v.filePath | media"></video>
              }
              <div class="card-body"><h3 class="h6 mb-0">{{ v.caption | bi: v.captionNepali }}</h3></div>
            </div>
          </div>
        } @empty { <app-empty /> }
      </div>
      <app-pager [page]="videos.value().page" [totalPages]="videos.value().totalPages" [totalCount]="videos.value().totalCount" (pageChange)="page.set($event)" />
    </div>`
})
export class VideoGalleryPage {
  page = signal(1);
  videos = apiResource<Paged<GalleryItemDto>>(() => apiUrl('/api/gallery/videos' + toQuery({ page: this.page(), pageSize: 12 })), { defaultValue: empty() });
  constructor() { inject(SiteService).setPage('Video Gallery'); }
}

// =====================================================================================
// News / notices / articles / static pages
// =====================================================================================
@Component({
  selector: 'app-news',
  imports: [RouterLink, DatePipe, TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, PagerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'nav.news' | t" />
    <div class="container">
      <ul class="nav nav-pills mb-4 gap-1">
        @for (t of types; track t.value) {
          <li class="nav-item"><button class="nav-link" [class.active]="type() === t.value" (click)="type.set(t.value); page.set(1)">{{ t.label }}</button></li>
        }
      </ul>
      <div class="row g-4">
        @for (p of posts.value().items; track p.id) {
          <div class="col-md-6 col-lg-4">
            <div class="card card-tile">
              @if (p.image) { <img [src]="p.image | media" class="card-img-top" [alt]="p.title" loading="lazy"> }
              <div class="card-body">
                <div class="d-flex justify-content-between small mb-2">
                  <span class="badge text-bg-secondary">{{ p.postType }}</span>
                  <span class="text-body-secondary">{{ p.publishedAt | date: 'mediumDate' }}</span>
                </div>
                <h3 class="h6">@if (p.isPinned) { <i class="bi bi-pin-angle-fill text-accent"></i> } {{ p.title | bi: p.titleNepali }}</h3>
                <p class="small text-body-secondary">{{ p.summary }}</p>
                <a [routerLink]="['/news', p.slug]" class="stretched-link small">{{ 'common.viewDetails' | t }} →</a>
              </div>
            </div>
          </div>
        } @empty { <app-empty /> }
      </div>
      <app-pager [page]="posts.value().page" [totalPages]="posts.value().totalPages" [totalCount]="posts.value().totalCount" (pageChange)="page.set($event)" />
    </div>`
})
export class NewsListPage {
  types = [
    { value: '', label: 'All' }, { value: 'News', label: 'News' }, { value: 'Notice', label: 'Notices' },
    { value: 'Article', label: 'Tourism Articles' }, { value: 'Blog', label: 'Blogs' }
  ];
  type = signal('');
  page = signal(1);
  posts = apiResource<Paged<PostListItem>>(() => apiUrl('/api/content' + toQuery({ type: this.type(), page: this.page(), pageSize: 12 })), { defaultValue: empty() });
  constructor() { inject(SiteService).setPage('News & Notices'); }
}

/** News/article detail, and CMS "Page" content (about, privacy-policy, terms-and-conditions). */
@Component({
  selector: 'app-post',
  imports: [DatePipe, RouterLink, TranslatePipe, BilingualPipe, MediaPipe, PageHeaderComponent, SpinnerComponent],
  template: `
    @if (post.isLoading()) { <app-spinner /> }
    @else if (post.value(); as p) {
      <app-page-header [title]="p.title | bi: p.titleNepali" [parent]="p.postType === 'Page' ? null : { label: ('nav.news' | t), link: '/news' }" />
      <article class="container" style="max-width: 860px">
        @if (p.postType !== 'Page') {
          <p class="text-body-secondary small"><i class="bi bi-calendar3"></i> {{ p.publishedAt | date: 'longDate' }}
            @if (p.author) { · <i class="bi bi-person"></i> {{ p.author }} } · <i class="bi bi-eye"></i> {{ p.viewCount }}</p>
        }
        @if (p.image) { <img [src]="p.image | media" class="img-fluid rounded mb-4 w-100" [alt]="p.title"> }
        <div class="rich-text" [innerHTML]="p.body | bi: p.bodyNepali"></div>
        @if (p.tags.length) {
          <div class="mt-4">@for (t of p.tags; track t) { <span class="badge text-bg-light me-1">#{{ t }}</span> }</div>
        }
      </article>
    } @else {
      <app-page-header [title]="fallbackTitle()" />
      <div class="container" style="max-width: 860px">
        @if (effectiveSlug() === 'about') {
          <p class="lead">Karnali Province is home to Rara Lake, Shey Phoksundo, the Karnali River, ancient heritage sites, festivals,
            local cuisine and welcoming community homestays.</p>
          <p>This official portal helps visitors discover destinations, plan their visit and book verified homestays.
            <a routerLink="/destinations">Explore destinations</a> or <a routerLink="/contact">contact us</a>.</p>
        } @else {
          <p class="text-body-secondary">This page has not been published yet.</p>
        }
      </div>
    }`
})
export class PostPage {
  slug = input<string>();
  effectiveSlug = computed(() => this.slug() ?? '');
  private site = inject(SiteService);
  post = apiResource<PostDetail>(() => this.effectiveSlug() ? apiUrl('/api/content/' + encodeURIComponent(this.effectiveSlug())) : undefined);
  fallbackTitle = computed(() => this.effectiveSlug().replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));

  constructor() {
    effect(() => {
      const p = this.post.value();
      if (p) this.site.setPage(p.metaTitle || p.title, p.metaDescription || p.summary, p.image);
      else this.site.setPage(this.fallbackTitle());
    });
  }
}

// =====================================================================================
// Contact (inquiry form)
// =====================================================================================
@Component({
  selector: 'app-contact',
  imports: [ReactiveFormsModule, TranslatePipe, PageHeaderComponent, MapComponent],
  template: `
    <app-page-header [title]="'nav.contact' | t" />
    <div class="container">
      <div class="row g-4">
        <div class="col-lg-5">
          <div class="card admin-card p-4 h-100">
            <h2 class="h5 mb-3">{{ 'footer.contactUs' | t }}</h2>
            <p><i class="bi bi-geo-alt text-primary me-2"></i>{{ site.get('Contact.Address') }}</p>
            @if (site.get('Contact.Phone')) { <p><i class="bi bi-telephone text-primary me-2"></i>{{ site.get('Contact.Phone') }}</p> }
            @if (site.get('Contact.Email')) { <p><i class="bi bi-envelope text-primary me-2"></i>{{ site.get('Contact.Email') }}</p> }
            <app-map [points]="mapPoints()" height="260px" />
          </div>
        </div>
        <div class="col-lg-7">
          <div class="card admin-card p-4">
            <h2 class="h5 mb-3">{{ 'hs.sendInquiry' | t }}</h2>
            @if (sent()) {
              <div class="alert alert-success"><i class="bi bi-check-circle me-2"></i>Thank you! Your inquiry has been received. We will reply by e-mail.</div>
              <button class="btn btn-outline-primary" (click)="sent.set(false)">Send another</button>
            } @else {
              <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
                <div class="row g-3">
                  <div class="col-md-6"><label class="form-label">{{ 'common.name' | t }} *</label><input class="form-control" formControlName="name"></div>
                  <div class="col-md-6"><label class="form-label">{{ 'common.email' | t }} *</label><input type="email" class="form-control" formControlName="email"></div>
                  <div class="col-md-6"><label class="form-label">{{ 'common.phone' | t }}</label><input class="form-control" formControlName="phone"></div>
                  <div class="col-md-6"><label class="form-label">Country</label><input class="form-control" formControlName="country"></div>
                  <div class="col-12"><label class="form-label">{{ 'common.subject' | t }} *</label><input class="form-control" formControlName="subject"></div>
                  <div class="col-12"><label class="form-label">{{ 'common.message' | t }} *</label><textarea rows="5" class="form-control" formControlName="message"></textarea></div>
                </div>
                @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
                <button class="btn btn-primary mt-3" [disabled]="busy()"><i class="bi bi-send me-1"></i>{{ 'common.submit' | t }}</button>
              </form>
            }
          </div>
        </div>
      </div>
    </div>`
})
export class ContactPage {
  protected site = inject(SiteService);
  private api = inject(ApiService);
  form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    email: ['', [Validators.required, Validators.email]],
    phone: [''],
    country: [''],
    subject: ['', [Validators.required, Validators.maxLength(200)]],
    message: ['', [Validators.required, Validators.maxLength(4000)]],
  });
  busy = signal(false);
  sent = signal(false);
  error = signal('');
  mapPoints = computed(() => {
    const lat = +this.site.get('Map.DefaultLatitude'), lng = +this.site.get('Map.DefaultLongitude');
    return lat && lng ? [{ lat, lng, title: this.site.siteName(), type: 'destination' }] : [];
  });

  constructor() { this.site.setPage('Contact'); }

  submit() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Please fill all required fields with valid values.'); return; }
    this.busy.set(true);
    this.error.set('');
    this.api.post('/api/inquiry', this.form.getRawValue()).subscribe({
      next: () => { this.sent.set(true); this.form.reset(); this.busy.set(false); },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }
}

// =====================================================================================
// Downloads
// =====================================================================================
@Component({
  selector: 'app-downloads',
  imports: [DatePipe, TranslatePipe, BilingualPipe, FileSizePipe, PageHeaderComponent, PagerComponent, EmptyStateComponent],
  template: `
    <app-page-header [title]="'nav.downloads' | t" />
    <div class="container">
      <div class="table-responsive">
        <table class="table table-hover bg-white shadow-sm rounded">
          <thead><tr><th>Title</th><th>Category</th><th>Size</th><th>Date</th><th></th></tr></thead>
          <tbody>
            @for (d of files.value().items; track d.id) {
              <tr>
                <td>{{ d.title | bi: d.titleNepali }}</td><td>{{ d.category }}</td><td>{{ d.fileSize | fileSize }}</td>
                <td>{{ d.createdAt | date: 'mediumDate' }}</td>
                <td class="text-end"><a class="btn btn-sm btn-outline-primary" [href]="href(d)" download><i class="bi bi-download"></i></a></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!files.value().items.length) { <app-empty /> }
      <app-pager [page]="files.value().page" [totalPages]="files.value().totalPages" [totalCount]="files.value().totalCount" (pageChange)="page.set($event)" />
    </div>`
})
export class DownloadsPage {
  page = signal(1);
  files = apiResource<Paged<DownloadDto>>(() => apiUrl('/api/downloads' + toQuery({ page: this.page() })), { defaultValue: empty() });
  constructor() { inject(SiteService).setPage('Downloads'); }
  href(d: DownloadDto) { return apiUrl(d.filePath); }
}

// =====================================================================================
// Complaint registration, tracking and feedback
// =====================================================================================
@Component({
  selector: 'app-complaint',
  imports: [ReactiveFormsModule, DatePipe, TranslatePipe, HumanizePipe, PageHeaderComponent, StatusBadgeComponent, StarInputComponent],
  template: `
    <app-page-header [title]="'nav.complaint' | t" subtitle="Register a complaint about tourism services, infrastructure or homestays and follow its progress." />
    <div class="container">
      <ul class="nav nav-pills mb-4">
        <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'new'" (click)="tab.set('new')">{{ 'complaint.submit' | t }}</button></li>
        <li class="nav-item"><button class="nav-link" [class.active]="tab() === 'track'" (click)="tab.set('track')">{{ 'complaint.track' | t }}</button></li>
      </ul>

      @if (tab() === 'new') {
        <div class="card admin-card p-4" style="max-width: 760px">
          @if (submitted(); as s) {
            <div class="alert alert-success">
              <h2 class="h5"><i class="bi bi-check-circle me-2"></i>Complaint registered</h2>
              <p class="mb-1">Your tracking number is <b class="fs-5">{{ s }}</b>.</p>
              <p class="mb-0 small">Keep this number with your phone number to track progress.</p>
            </div>
            <button class="btn btn-outline-primary" (click)="trackForm.patchValue({ trackingNumber: s, phone: form.value.phone ?? '' }); tab.set('track'); track()">Track now</button>
          } @else {
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="row g-3">
                <div class="col-md-6"><label class="form-label">{{ 'common.name' | t }} *</label><input class="form-control" formControlName="citizenName"></div>
                <div class="col-md-6"><label class="form-label">{{ 'common.phone' | t }} *</label><input class="form-control" formControlName="phone"></div>
                <div class="col-md-6"><label class="form-label">{{ 'common.email' | t }}</label><input type="email" class="form-control" formControlName="email"></div>
                <div class="col-md-6"><label class="form-label">{{ 'common.address' | t }}</label><input class="form-control" formControlName="address"></div>
                <div class="col-md-8"><label class="form-label">Complaint title *</label><input class="form-control" formControlName="title"></div>
                <div class="col-md-4"><label class="form-label">{{ 'common.category' | t }}</label>
                  <select class="form-select" formControlName="category">
                    @for (c of categories; track c) { <option [value]="c">{{ c | humanize }}</option> }
                  </select>
                </div>
                <div class="col-12"><label class="form-label">{{ 'common.description' | t }} *</label><textarea rows="5" class="form-control" formControlName="description"></textarea></div>
                <div class="col-12"><label class="form-label">Attachment (image or PDF, optional)</label>
                  <input type="file" class="form-control" accept="image/*,.pdf,.doc,.docx" (change)="file = $any($event.target).files?.[0] ?? null"></div>
              </div>
              @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
              <button class="btn btn-primary mt-3" [disabled]="busy()">{{ 'common.submit' | t }}</button>
            </form>
          }
        </div>
      } @else {
        <div class="card admin-card p-4 mb-4" style="max-width: 760px">
          <form class="row g-2 align-items-end" [formGroup]="trackForm" (ngSubmit)="track()">
            <div class="col-md-5"><label class="form-label">{{ 'complaint.trackingNumber' | t }}</label><input class="form-control" formControlName="trackingNumber" placeholder="CMP-..."></div>
            <div class="col-md-4"><label class="form-label">{{ 'common.phone' | t }}</label><input class="form-control" formControlName="phone"></div>
            <div class="col-md-3"><button class="btn btn-primary w-100" [disabled]="busy()">{{ 'common.search' | t }}</button></div>
          </form>
          @if (error()) { <div class="alert alert-danger mt-3 mb-0">{{ error() }}</div> }
        </div>
        @if (complaint(); as c) {
          <div class="card admin-card p-4" style="max-width: 760px">
            <div class="d-flex justify-content-between flex-wrap gap-2">
              <div><h2 class="h5 mb-1">{{ c.title }}</h2><small class="text-body-secondary">{{ c.trackingNumber }} · {{ c.category | humanize }} · {{ c.createdAt | date: 'medium' }}</small></div>
              <app-status [value]="c.status" />
            </div>
            <p class="mt-3">{{ c.description }}</p>
            @if (c.assignedDepartment) { <p class="small"><b>Department:</b> {{ c.assignedDepartment | humanize }}</p> }
            @if (c.resolutionDetails) { <div class="alert alert-success small"><b>Resolution:</b> {{ c.resolutionDetails }}</div> }
            <h3 class="h6 mt-3">Progress</h3>
            <ul class="timeline list-unstyled">
              @for (u of c.timeline; track $index) {
                <li class="mb-3 ps-3 border-start border-2 border-primary">
                  <app-status [value]="u.status" /> <small class="text-body-secondary ms-2">{{ u.timestampUtc | date: 'medium' }}</small>
                  @if (u.remarks) { <div class="small mt-1">{{ u.remarks }}</div> }
                </li>
              }
            </ul>
            @if ((c.status === 'Resolved' || c.status === 'Closed') && !c.feedbackRating) {
              <div class="border-top pt-3">
                <h3 class="h6">Rate the resolution</h3>
                <app-star-input [(value)]="feedbackRating" />
                <textarea class="form-control my-2" rows="2" placeholder="Comments (optional)" #fc></textarea>
                <button class="btn btn-primary btn-sm" [disabled]="!feedbackRating()" (click)="feedback(fc.value)">{{ 'common.submit' | t }}</button>
              </div>
            } @else if (c.feedbackRating) {
              <p class="small text-success mb-0"><i class="bi bi-star-fill text-warning"></i> You rated this resolution {{ c.feedbackRating }}/5. Thank you!</p>
            }
          </div>
        }
      }
    </div>`
})
export class ComplaintPage {
  private api = inject(ApiService);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  tab = signal<'new' | 'track'>('new');
  categories = ['Tourism', 'Infrastructure', 'Service', 'Homestay', 'Sanitation', 'Safety', 'Other'];
  form = this.fb.nonNullable.group({
    citizenName: ['', Validators.required], phone: ['', Validators.required], email: ['', Validators.email], address: [''],
    title: ['', [Validators.required, Validators.maxLength(200)]], description: ['', [Validators.required, Validators.maxLength(4000)]], category: ['Tourism']
  });
  trackForm = this.fb.nonNullable.group({ trackingNumber: ['', Validators.required], phone: ['', Validators.required] });
  file: File | null = null;
  busy = signal(false);
  error = signal('');
  submitted = signal<string | null>(null);
  complaint = signal<ComplaintDto | null>(null);
  feedbackRating = signal(0);

  constructor() { inject(SiteService).setPage('Complaints'); }

  submit() {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Please fill all required fields.'); return; }
    const fd = new FormData();
    Object.entries(this.form.getRawValue()).forEach(([k, v]) => v && fd.append(k[0].toUpperCase() + k.slice(1), v));
    if (this.file) fd.append('Attachment', this.file);
    this.busy.set(true);
    this.error.set('');
    this.api.upload<{ trackingNumber: string }>('/api/complaint', fd).subscribe({
      next: r => { this.submitted.set(r.trackingNumber); this.busy.set(false); },
      error: e => { this.error.set(problemMessage(e)); this.busy.set(false); }
    });
  }

  track() {
    if (this.trackForm.invalid) return;
    this.busy.set(true);
    this.error.set('');
    this.api.post<ComplaintDto>('/api/complaint/track', this.trackForm.getRawValue()).subscribe({
      next: c => { this.complaint.set(c); this.busy.set(false); },
      error: (e: HttpErrorResponse) => { this.complaint.set(null); this.error.set(e.status === 404 ? 'No complaint found for this tracking number and phone.' : problemMessage(e)); this.busy.set(false); }
    });
  }

  feedback(comment: string) {
    const c = this.complaint()!;
    this.api.post('/api/complaint/feedback', { trackingNumber: c.trackingNumber, phone: c.phone, rating: this.feedbackRating(), comment }).subscribe({
      next: () => { this.toast.success('Thank you for your feedback.'); this.track(); },
      error: e => this.toast.error(problemMessage(e))
    });
  }
}

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, TranslatePipe],
  template: `
    <div class="container text-center py-5">
      <div class="display-1 fw-bold text-primary">404</div>
      <p class="lead">The page you are looking for could not be found.</p>
      <a routerLink="/" class="btn btn-primary">{{ 'nav.home' | t }}</a>
    </div>`
})
export class NotFoundPage {
  constructor() { inject(SiteService).setPage('Page not found'); }
}
