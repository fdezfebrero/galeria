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
import { RouterOutlet } from '@angular/router';
import { Photo } from '../../core/models/photo.model';
import { GalleryStore } from '../../core/services/gallery-store';
import { AddMediaDialog } from '../contribute/add-media-dialog/add-media-dialog';
import { PhotoCard } from './photo-card/photo-card';

const TARGET_CARD_WIDTH_PX = 200;
const MAX_COLUMNS = 12;
const MIN_COLUMNS = 2;
/** How much the card under the pointer grows (1 + boost). */
const MAX_SCALE_BOOST = 0.55;
/** Radius of the magnification circle, relative to the largest grid step. */
const FALLOFF_RADIUS_FACTOR = 1.6;
const PREFETCH_MARGIN_PX = 900;
/** Easing time constant (ms) for the scale animation; lower = snappier. */
const EASE_TAU_MS = 70;
/** Minimum gap (px) kept between an enlarged card and the viewport edges/header. */
const EDGE_MARGIN_PX = 10;

export function columnsForWidth(width: number): number {
  const cols = Math.round(width / TARGET_CARD_WIDTH_PX);
  return Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, cols));
}

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

interface GridMetrics {
  left: number;
  top: number;
  cardW: number;
  cardH: number;
  pitchX: number;
  pitchY: number;
  cols: number;
  radius: number;
}

@Component({
  selector: 'app-gallery-page',
  imports: [RouterOutlet, PhotoCard, AddMediaDialog],
  templateUrl: './gallery-page.html',
  styleUrl: './gallery-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:resize)': 'onResize()',
    '(window:scroll)': 'onWindowScroll()',
  },
})
export class GalleryPage {
  protected readonly store = inject(GalleryStore);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = signal('');
  protected readonly dialogOpen = signal(false);
  protected readonly columns = signal(columnsForWidth(window.innerWidth));
  protected readonly compact = signal(window.innerWidth < 600);

  protected readonly visiblePhotos = computed<Photo[]>(() => {
    const terms = normalizeText(this.query().trim()).split(/\s+/).filter(Boolean);
    const photos = this.store.photos();
    if (terms.length === 0) return photos;
    return photos.filter((photo) => {
      const kind = photo.kind === 'video' ? 'video vídeo' : 'foto fotografía';
      const haystack = normalizeText(
        `${photo.title} ${photo.author} ${photo.location} ${photo.category} ${photo.description} ${photo.tags.join(' ')} ${kind}`,
      );
      return terms.every((term) => haystack.includes(term));
    });
  });

  protected readonly hasQuery = computed(() => this.query().trim().length > 0);

  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private observer: IntersectionObserver | null = null;

  // Magnification around the pointer, eased frame by frame.
  private metrics: GridMetrics | null = null;
  private pointer: { x: number; y: number } | null = null;
  private targets = new Map<HTMLElement, number>();
  private currentScales = new Map<HTMLElement, number>();
  private frameId = 0;
  private pointerFrameId = 0;
  private lastFrameTime = 0;

  constructor() {
    void this.store.loadCommunity();
    this.destroyRef.onDestroy(() => {
      this.observer?.disconnect();
      this.resetMagnification();
    });

    // Observe the sentinel once it is rendered.
    effect((onCleanup) => {
      const sentinel = this.sentinel()?.nativeElement;
      if (!sentinel) return;
      this.observer?.disconnect();
      this.observeSentinel(sentinel);
      onCleanup(() => this.observer?.disconnect());
    });

    // Keep loading while the end of the list is inside the prefetch margin.
    effect((onCleanup) => {
      const loading = this.store.loading();
      const count = this.store.photos().length;
      const error = this.store.error();
      const hasMore = this.store.hasMore();
      // While a search is active only the already loaded photos are filtered.
      if (this.hasQuery() || loading || error || !hasMore) return;
      if (count === 0) {
        void this.store.loadMore();
        return;
      }
      const frame = requestAnimationFrame(() => this.fillViewport());
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }

  protected onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.pointer = null;
    this.resetMagnification();
  }

  protected clearQuery(): void {
    this.query.set('');
    this.pointer = null;
    this.resetMagnification();
  }

  protected openAddDialog(): void {
    this.dialogOpen.set(true);
  }

  protected closeAddDialog(): void {
    this.dialogOpen.set(false);
  }

  protected onAdded(): void {
    this.pointer = null;
    this.resetMagnification();
    this.query.set('');
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  protected retry(): void {
    void this.store.loadMore();
  }

  protected onResize(): void {
    this.columns.set(columnsForWidth(window.innerWidth));
    this.compact.set(window.innerWidth < 600);
    this.metrics = null;
    if (this.pointer) this.queueTargets();
  }

  protected onWindowScroll(): void {
    if (this.pointer) this.metrics = null;
  }

  protected onPointerEnter(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.pointer = { x: event.clientX, y: event.clientY };
    this.metrics = this.measureGrid();
    this.queueTargets();
  }

  protected onPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.pointer = { x: event.clientX, y: event.clientY };
    if (!this.metrics) this.metrics = this.measureGrid();
    this.queueTargets();
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.pointer = null;
    this.metrics = null;
    this.clearTargets();
  }

  private queueTargets(): void {
    if (this.pointerFrameId) return;
    this.pointerFrameId = requestAnimationFrame(() => {
      this.pointerFrameId = 0;
      this.computeTargets();
    });
  }

  private clearTargets(): void {
    this.targets.clear();
    this.startAnimation();
  }

  private computeTargets(): void {
    const pointer = this.pointer;
    if (!pointer) {
      this.clearTargets();
      return;
    }
    if (!this.metrics) this.metrics = this.measureGrid();
    const metrics = this.metrics;
    const gridElement = this.grid()?.nativeElement;
    if (!metrics || !gridElement) {
      this.clearTargets();
      return;
    }

    this.targets.clear();
    const cards = gridElement.children;
    const count = cards.length;

    for (let index = 0; index < count; index += 1) {
      const card = cards[index] as HTMLElement;
      const col = index % metrics.cols;
      const row = Math.floor(index / metrics.cols);
      const cardLeft = metrics.left + col * metrics.pitchX;
      const cardTop = metrics.top + row * metrics.pitchY;
      const centerX = cardLeft + metrics.cardW / 2;
      const centerY = cardTop + metrics.cardH / 2;
      const dx = pointer.x - centerX;
      const dy = pointer.y - centerY;
      const distance = Math.hypot(dx, dy);
      const t = Math.max(0, 1 - distance / metrics.radius);
      if (t <= 0) continue;

      const smooth = t * t * (3 - 2 * t);
      const desiredScale = 1 + MAX_SCALE_BOOST * smooth;

      // Keep the enlarged card inside the viewport (and below the sticky header).
      const originPxX = Math.min(metrics.cardW, Math.max(0, pointer.x - cardLeft));
      const originPxY = Math.min(metrics.cardH, Math.max(0, pointer.y - cardTop));
      const viewportW = document.documentElement.clientWidth;
      const viewportH = document.documentElement.clientHeight;
      const header = document.querySelector('.top')?.getBoundingClientRect();
      const topLimit = Math.max(EDGE_MARGIN_PX, (header?.bottom ?? 0) + EDGE_MARGIN_PX);

      const room = (available: number, moving: number): number =>
        moving <= 0 ? Infinity : 1 + Math.max(0, available) / moving;
      const allowedScale = Math.max(
        1,
        Math.min(
          room(cardLeft - EDGE_MARGIN_PX, originPxX),
          room(viewportW - EDGE_MARGIN_PX - (cardLeft + metrics.cardW), metrics.cardW - originPxX),
          room(cardTop - topLimit, originPxY),
          room(viewportH - EDGE_MARGIN_PX - (cardTop + metrics.cardH), metrics.cardH - originPxY),
        ),
      );
      const scale = Math.min(desiredScale, allowedScale);
      if (scale <= 1.002) continue;

      this.targets.set(card, scale);
      card.style.setProperty('will-change', 'transform');
      card.style.setProperty(
        '--card-origin',
        `${((originPxX / metrics.cardW) * 100).toFixed(1)}% ${((originPxY / metrics.cardH) * 100).toFixed(1)}%`,
      );
      if (!this.currentScales.has(card)) card.style.setProperty('--card-scale', '1');
      card.style.zIndex = scale > 1.02 ? '30' : '';
    }

    this.startAnimation();
  }

  private startAnimation(): void {
    if (this.frameId) return;
    this.lastFrameTime = performance.now();
    this.frameId = requestAnimationFrame((now) => this.animate(now));
  }

  private animate(now: number): void {
    this.frameId = 0;
    const elapsed = this.lastFrameTime ? now - this.lastFrameTime : 16;
    this.lastFrameTime = now;
    const dt = Math.min(64, Math.max(1, elapsed));
    const k = 1 - Math.exp(-dt / EASE_TAU_MS);

    const animated = new Set<HTMLElement>();
    for (const element of this.targets.keys()) animated.add(element);
    for (const element of this.currentScales.keys()) animated.add(element);

    let moving = false;

    for (const element of animated) {
      const target = this.targets.get(element) ?? 1;
      const current = this.currentScales.get(element) ?? 1;
      const diff = target - current;
      let value: number;

      if (Math.abs(diff) < 0.002) {
        value = target;
      } else {
        value = current + diff * k;
        moving = true;
      }

      if (value === 1) {
        element.style.removeProperty('--card-scale');
        element.style.removeProperty('--card-origin');
        element.style.removeProperty('will-change');
        element.style.zIndex = '';
        this.currentScales.delete(element);
      } else {
        this.currentScales.set(element, value);
        element.style.setProperty('--card-scale', value.toFixed(3));
      }
    }

    if (moving) this.startAnimation();
  }

  private measureGrid(): GridMetrics | null {
    const grid = this.grid()?.nativeElement;
    if (!grid) return null;
    const first = grid.firstElementChild as HTMLElement | null;
    if (!first) return null;

    const cardW = first.offsetWidth;
    const cardH = first.offsetHeight;
    if (cardW === 0 || cardH === 0) return null;

    const gridRect = grid.getBoundingClientRect();
    const style = getComputedStyle(grid);
    const left =
      gridRect.left + parseFloat(style.paddingLeft) + (parseFloat(style.borderLeftWidth) || 0);
    const top =
      gridRect.top + parseFloat(style.paddingTop) + (parseFloat(style.borderTopWidth) || 0);
    const gapX = parseFloat(style.columnGap) || 0;
    const gapY = parseFloat(style.rowGap) || 0;
    const pitchX = cardW + gapX;
    const pitchY = cardH + gapY;

    return {
      left,
      top,
      cardW,
      cardH,
      pitchX,
      pitchY,
      cols: this.columns(),
      radius: FALLOFF_RADIUS_FACTOR * Math.max(pitchX, pitchY),
    };
  }

  private resetMagnification(): void {
    if (this.pointerFrameId) {
      cancelAnimationFrame(this.pointerFrameId);
      this.pointerFrameId = 0;
    }
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }

    const elements = new Set<HTMLElement>();
    for (const element of this.targets.keys()) elements.add(element);
    for (const element of this.currentScales.keys()) elements.add(element);

    for (const element of elements) {
      element.style.removeProperty('--card-scale');
      element.style.removeProperty('--card-origin');
      element.style.removeProperty('will-change');
      element.style.zIndex = '';
    }

    this.targets.clear();
    this.currentScales.clear();
    this.metrics = null;
  }

  private observeSentinel(sentinel: HTMLElement): void {
    this.observer = new IntersectionObserver(
      (entries) => {
        if (this.hasQuery()) return;
        if (entries.some((entry) => entry.isIntersecting)) void this.store.loadMore();
      },
      { rootMargin: `${PREFETCH_MARGIN_PX}px 0px` },
    );
    this.observer.observe(sentinel);
  }

  private fillViewport(): void {
    const store = this.store;
    const sentinel = this.sentinel()?.nativeElement;
    if (!sentinel) return;
    if (this.hasQuery() || store.loading() || store.error() || !store.hasMore()) return;
    const distanceToBottom = sentinel.getBoundingClientRect().top;
    if (distanceToBottom < window.innerHeight + PREFETCH_MARGIN_PX) void store.loadMore();
  }
}
