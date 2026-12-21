import { Injectable, computed, inject, signal } from '@angular/core';
import { ItemSubmission, StoredItem } from '../models/gallery.model';
import { Photo, PhotoMedia, PhotoSource } from '../models/photo.model';
import { PHOTO_SOURCE } from '../tokens/photo-source.token';
import { parseMediaLink } from '../utils/link-parser';
import { SubmissionApi } from './submission-api';

export const PAGE_SIZE = 20;

const COMMUNITY_TINTS = [
  '#7d8ea0',
  '#a3908a',
  '#8a9a8f',
  '#b09a7d',
  '#9a8aa8',
  '#7fa3a3',
  '#b58d7d',
  '#98a37d',
];

/** Key used to group submissions into the same card: accents/case/spacing ignored. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function buildMedia(item: StoredItem): PhotoMedia {
  const parsed = parseMediaLink(item.url, item.kind);
  const rawEmbed = item.url.trim().startsWith('<');
  const embedSrc =
    item.kind === 'embed' ? (parsed?.embedUrl ?? parsed?.fullUrl ?? item.url) : undefined;
  return {
    id: item.id,
    kind: item.kind,
    thumbUrl: parsed?.thumbUrl ?? item.url,
    cardUrl: parsed?.cardUrl ?? item.url,
    fullUrl: parsed?.fullUrl ?? item.url,
    videoUrl:
      item.kind === 'video'
        ? (parsed?.videoUrl ?? (parsed?.embedUrl ? undefined : item.url))
        : undefined,
    embedUrl: parsed?.embedUrl ?? embedSrc,
    durationLabel: parsed?.durationLabel,
    sourceUrl: rawEmbed ? (parsed?.fullUrl ?? item.url) : item.url,
  };
}

function firstFilled(items: StoredItem[], field: 'description' | 'author' | 'location'): string {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const value = items[index][field];
    if (value) return value;
  }
  return '';
}

/** Build one card per distinct title; links sharing a title become media of that card. */
export function buildCommunityPhotos(items: StoredItem[]): Photo[] {
  const groups = new Map<string, StoredItem[]>();
  for (const item of items) {
    const key = normalizeTitle(item.title);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }

  const photos: Photo[] = [];
  for (const [key, group] of groups) {
    const newest = group[0];
    const media = group.map(buildMedia);
    const primary = media[0];
    const color = COMMUNITY_TINTS[(key.charCodeAt(0) || 0) % COMMUNITY_TINTS.length];
    const tags = [...new Set(group.flatMap((item) => item.tags ?? []))];
    const comments = group.find((item) => (item.comments?.length ?? 0) > 0)?.comments ?? [];
    photos.push({
      id: `ficha-${encodeURIComponent(key)}`,
      kind: primary.kind,
      title: newest.title,
      description: firstFilled(group, 'description') || 'Enlace compartido por la comunidad.',
      author: firstFilled(group, 'author') || 'Comunidad',
      location: firstFilled(group, 'location') || 'Sin ubicación',
      tags,
      comments,
      date: newest.createdAt,
      camera: 'Enlace externo',
      category: 'Comunidad',
      color,
      thumbUrl: primary.thumbUrl,
      cardUrl: primary.cardUrl,
      fullUrl: primary.fullUrl,
      durationLabel: primary.durationLabel,
      videoUrl: primary.videoUrl,
      embedUrl: primary.embedUrl,
      sourceUrl: primary.sourceUrl,
      media,
    });
  }
  return photos;
}

@Injectable({ providedIn: 'root' })
export class GalleryStore {
  private readonly source = inject(PHOTO_SOURCE);
  private readonly api = inject(SubmissionApi);

  private readonly _photos = signal<Photo[]>([]);
  private readonly _loading = signal(false);
  private readonly _hasMore = signal(true);
  private readonly _error = signal<string | null>(null);
  private readonly _communityLoaded = signal(false);

  readonly photos = this._photos.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly hasMore = this._hasMore.asReadonly();
  readonly error = this._error.asReadonly();
  readonly communityLoaded = this._communityLoaded.asReadonly();
  readonly count = computed(() => this._photos().length);

  private cursor: string | null = null;
  private readonly seen = new Set<string>();
  private inFlight: Promise<void> | null = null;
  private communityRequested = false;
  private items: StoredItem[] = [];
  private remotePhotos: Photo[] = [];

  loadMore(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (!this._hasMore()) return Promise.resolve();

    this._loading.set(true);
    this._error.set(null);
    this.inFlight = this.source
      .getPage({ cursor: this.cursor, limit: PAGE_SIZE })
      .then((page) => {
        const fresh = page.items.filter((photo) => !this.seen.has(photo.id));
        for (const photo of fresh) this.seen.add(photo.id);
        if (fresh.length > 0) {
          this.remotePhotos = [...this.remotePhotos, ...fresh];
          this.rebuildPhotos();
        }
        this.cursor = page.nextCursor ?? null;
        this._hasMore.set(page.hasMore);
      })
      .catch(() => {
        this._error.set('No se pudieron cargar las fotografías.');
      })
      .finally(() => {
        this._loading.set(false);
        this.inFlight = null;
      });
    return this.inFlight;
  }

  loadCommunity(): Promise<void> {
    if (this.communityRequested) return Promise.resolve();
    this.communityRequested = true;
    return this.api
      .list()
      .then((items) => {
        this.items = items;
        this.rebuildPhotos();
      })
      .catch(() => undefined)
      .finally(() => this._communityLoaded.set(true));
  }

  async submitItem(input: ItemSubmission): Promise<StoredItem> {
    const result = await this.api.submit(input);
    this.items = [result.item, ...this.items];
    this.rebuildPhotos();
    return result.item;
  }

  async addComment(photoTitle: string, author: string, text: string) {
    const result = await this.api.submitComment({
      type: 'comment',
      ficha: photoTitle,
      author,
      text,
    });
    const key = normalizeTitle(photoTitle);
    this.items = this.items.map((item) =>
      normalizeTitle(item.title) === key ? { ...item, comments: result.comments } : item,
    );
    this.rebuildPhotos();
    return result.comment;
  }

  async findPhoto(id: string): Promise<Photo | null> {
    const local = this._photos().find((photo) => photo.id === id);
    if (local) return local;
    try {
      return await this.source.getById(id);
    } catch {
      return null;
    }
  }

  private rebuildPhotos(): void {
    this._photos.set([...buildCommunityPhotos(this.items), ...this.remotePhotos]);
  }
}
