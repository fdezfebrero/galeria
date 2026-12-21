import { StoredItem } from '../models/gallery.model';
import { buildCommunityPhotos, normalizeTitle } from './gallery-store';

function item(overrides: Partial<StoredItem>): StoredItem {
  return {
    id: crypto.randomUUID(),
    url: 'https://example.com/a.jpg',
    kind: 'photo',
    title: 'Ficha',
    description: '',
    author: '',
    location: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('normalizeTitle', () => {
  it('ignores case, accents and extra spaces', () => {
    expect(normalizeTitle('  Río  entre MONTAÑAS ')).toBe('rio entre montanas');
  });
});

describe('buildCommunityPhotos', () => {
  it('groups links with the same title (ignoring case and accents) into one card', () => {
    const items = [
      item({
        id: 'new',
        title: 'Río entre montañas',
        url: 'https://example.com/b.jpg',
        createdAt: '2026-02-02T00:00:00.000Z',
      }),
      item({
        id: 'other',
        title: 'Otra ficha',
        url: 'https://example.com/c.jpg',
      }),
      item({
        id: 'old',
        title: 'rio entre  montañas',
        url: 'https://youtu.be/dQw4w9WgXcQ',
        kind: 'video',
        description: 'Primera descripción',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ];

    const photos = buildCommunityPhotos(items);
    expect(photos).toHaveLength(2);

    const rio = photos.find((photo) => normalizeTitle(photo.title) === 'rio entre montanas')!;
    expect(rio.media).toHaveLength(2);
    expect(rio.media.map((media) => media.id)).toEqual(['new', 'old']);
    expect(rio.kind).toBe('photo');
    expect(rio.description).toBe('Primera descripción');
    expect(rio.media[1].kind).toBe('video');
    expect(rio.media[1].embedUrl).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(rio.id).toBe('ficha-rio%20entre%20montanas');
  });

  it('keeps separate cards for different titles and exposes every photo as media', () => {
    const photos = buildCommunityPhotos([
      item({ id: 'a', title: 'Uno' }),
      item({ id: 'b', title: 'Dos', kind: 'video', url: 'https://cdn.example.com/v.mp4' }),
    ]);
    expect(photos).toHaveLength(2);
    expect(photos[0].media).toHaveLength(1);
    expect(photos[1].kind).toBe('video');
    expect(photos[1].media[0].videoUrl).toBe('https://cdn.example.com/v.mp4');
  });
});
