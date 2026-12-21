import { DatePipe, Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { Photo, PhotoMedia } from '../../core/models/photo.model';
import { GalleryStore } from '../../core/services/gallery-store';

@Component({
  selector: 'app-photo-viewer',
  imports: [DatePipe],
  templateUrl: './photo-viewer.html',
  styleUrl: './photo-viewer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(document:keydown.arrowleft)': 'prev()',
    '(document:keydown.arrowright)': 'next()',
  },
})
export class PhotoViewer {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly store = inject(GalleryStore);

  protected readonly currentId = signal<string | null>(null);
  protected readonly photo = signal<Photo | null>(null);
  protected readonly mediaIndex = signal(0);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly mediaFailed = signal(false);

  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  private pointerStart: { x: number; y: number; id: number } | null = null;

  protected readonly photos = computed(() => this.store.photos());
  protected readonly index = computed(() => {
    const id = this.currentId();
    return id ? this.photos().findIndex((item) => item.id === id) : -1;
  });
  protected readonly position = computed(() => (this.index() >= 0 ? this.index() + 1 : 0));
  protected readonly mediaList = computed<PhotoMedia[]>(() => {
    const photo = this.photo();
    if (!photo) return [];
    if (photo.media.length > 0) return photo.media;
    return [
      {
        id: photo.id,
        kind: photo.kind,
        thumbUrl: photo.thumbUrl,
        cardUrl: photo.cardUrl,
        fullUrl: photo.fullUrl,
        durationLabel: photo.durationLabel,
        dimensions: photo.dimensions,
        videoUrl: photo.videoUrl,
        embedUrl: photo.embedUrl,
        sourceUrl: photo.sourceUrl,
      },
    ];
  });
  protected readonly media = computed<PhotoMedia | null>(
    () => this.mediaList()[this.mediaIndex()] ?? null,
  );
  protected readonly hasMultipleMedia = computed(() => this.mediaList().length > 1);
  protected readonly embedUrl = computed<SafeResourceUrl | null>(() => {
    const media = this.media();
    const source = media?.embedUrl ?? media?.videoUrl;
    return source ? this.sanitizer.bypassSecurityTrustResourceUrl(source) : null;
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      void this.open(params.get('id'));
    });

    this.destroyRef.onDestroy(() => {
      document.body.style.removeProperty('overflow');
    });

    // Keep the active thumbnail visible in the strip.
    effect(() => {
      this.currentId();
      this.mediaIndex();
      const strip = this.strip()?.nativeElement;
      if (!strip) return;
      const active = strip.querySelector<HTMLElement>('.thumb.is-active');
      active?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    });
  }

  private async open(id: string | null): Promise<void> {
    if (!id) {
      this.fail();
      return;
    }
    this.currentId.set(id);
    this.mediaIndex.set(0);
    this.mediaFailed.set(false);
    this.notFound.set(false);
    document.body.style.overflow = 'hidden';

    const cached = this.photos().find((item) => item.id === id) ?? null;
    if (cached) {
      this.photo.set(cached);
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    // Deep link on a cold load: give the store a chance to hydrate first.
    if (!this.store.communityLoaded()) await this.store.loadCommunity();
    if (this.store.hasMore()) await this.store.loadMore();

    if (this.route.snapshot.paramMap.get('id') !== id) return;

    const found =
      this.store.photos().find((item) => item.id === id) ?? (await this.store.findPhoto(id));
    if (found) {
      this.photo.set(found);
    } else {
      this.fail();
    }
    this.loading.set(false);
  }

  private fail(): void {
    this.photo.set(null);
    this.loading.set(false);
    this.notFound.set(true);
  }

  protected onEscape(): void {
    this.close();
  }

  protected close(): void {
    document.body.style.removeProperty('overflow');
    const navigationId = (history.state as { navigationId?: number } | null)?.navigationId ?? 0;
    if (this.route.parent && navigationId > 1) {
      this.location.back();
    } else {
      void this.router.navigate(['/'], { replaceUrl: true });
    }
  }

  protected prev(): void {
    if (this.hasMultipleMedia()) {
      this.selectMedia((this.mediaIndex() - 1 + this.mediaList().length) % this.mediaList().length);
      return;
    }
    const index = this.index();
    const photos = this.photos();
    if (photos.length < 2) return;
    const target = photos[(index - 1 + photos.length) % photos.length];
    void this.router.navigate(['/foto', target.id], { replaceUrl: true });
  }

  protected next(): void {
    if (this.hasMultipleMedia()) {
      this.selectMedia((this.mediaIndex() + 1) % this.mediaList().length);
      return;
    }
    const index = this.index();
    const photos = this.photos();
    if (photos.length < 2) return;
    const target = photos[(index + 1) % photos.length];
    void this.router.navigate(['/foto', target.id], { replaceUrl: true });
  }

  protected select(photo: Photo): void {
    if (photo.id === this.currentId()) return;
    void this.router.navigate(['/foto', photo.id], { replaceUrl: true });
  }

  protected selectMedia(index: number): void {
    if (index === this.mediaIndex()) return;
    this.mediaFailed.set(false);
    this.mediaIndex.set(index);
  }

  protected onMediaError(): void {
    this.mediaFailed.set(true);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }

  protected onPointerUp(event: PointerEvent): void {
    const start = this.pointerStart;
    this.pointerStart = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) this.next();
    else this.prev();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }
}
