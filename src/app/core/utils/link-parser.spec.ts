import { extractIframeSrc, extractVideoTag, parseMediaLink, withKind } from './link-parser';

describe('parseMediaLink', () => {
  it('rejects empty and non-http values', () => {
    expect(parseMediaLink('')).toBeNull();
    expect(parseMediaLink('no es una url')).toBeNull();
    expect(parseMediaLink('javascript:alert(1)')).toBeNull();
    expect(parseMediaLink('ftp://example.com/a.jpg')).toBeNull();
  });

  it('detects direct image links', () => {
    const parsed = parseMediaLink('https://example.com/foto.JPG?w=800');
    expect(parsed?.kind).toBe('photo');
    expect(parsed?.fullUrl).toBe('https://example.com/foto.JPG?w=800');
    expect(parsed?.videoUrl).toBeUndefined();
  });

  it('detects direct video links', () => {
    const parsed = parseMediaLink('https://cdn.example.com/clip.mp4');
    expect(parsed?.kind).toBe('video');
    expect(parsed?.videoUrl).toBe('https://cdn.example.com/clip.mp4');
  });

  it('builds a YouTube embed from watch, youtu.be, shorts and live links', () => {
    const cases = [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?t=10',
      'https://m.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/live/dQw4w9WgXcQ',
    ];
    for (const url of cases) {
      const parsed = parseMediaLink(url);
      expect(parsed?.kind).toBe('video');
      expect(parsed?.embedUrl).toBe(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0',
      );
      expect(parsed?.cardUrl).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    }
  });

  it('builds a Vimeo embed', () => {
    const parsed = parseMediaLink('https://vimeo.com/76979871');
    expect(parsed?.kind).toBe('video');
    expect(parsed?.embedUrl).toBe('https://player.vimeo.com/video/76979871?autoplay=1');
    expect(parsed?.cardUrl).toBe('https://vumbnail.com/76979871.jpg');
  });

  it('falls back to the forced kind for unknown links', () => {
    expect(parseMediaLink('https://example.com/pagina', 'video')?.kind).toBe('video');
    expect(parseMediaLink('https://example.com/pagina')?.kind).toBe('photo');
  });

  it('re-wraps a parsed link with another kind', () => {
    const youtube = parseMediaLink('https://youtu.be/dQw4w9WgXcQ')!;
    expect(withKind(youtube, 'photo')).toMatchObject({ kind: 'photo' });
    expect(withKind(youtube, 'photo').embedUrl).toBeUndefined();

    const image = parseMediaLink('https://example.com/a.jpg')!;
    const asVideo = withKind(image, 'video');
    expect(asVideo.kind).toBe('video');
    expect(asVideo.videoUrl).toBe('https://example.com/a.jpg');
  });

  it('parses pasted iframe snippets as iframe embeds', () => {
    const html =
      '<iframe src="https://player.example.com/embed/abc?x=1&amp;y=2" width="640" height="360" allowfullscreen></iframe>';
    expect(extractIframeSrc(html)).toBe('https://player.example.com/embed/abc?x=1&y=2');
    const parsed = parseMediaLink(html);
    expect(parsed?.kind).toBe('embed');
    expect(parsed?.embedUrl).toBe('https://player.example.com/embed/abc?x=1&y=2');
    expect(parseMediaLink('<iframe src="javascript:alert(1)"></iframe>')).toBeNull();
  });

  it('parses pasted video tags and source children', () => {
    const html =
      '<video controls poster="https://example.com/p.jpg"><source src="https://cdn.example.com/v.mp4" type="video/mp4"></video>';
    expect(extractVideoTag(html)).toEqual({
      src: 'https://cdn.example.com/v.mp4',
      poster: 'https://example.com/p.jpg',
    });
    const parsed = parseMediaLink(html);
    expect(parsed?.kind).toBe('video');
    expect(parsed?.videoUrl).toBe('https://cdn.example.com/v.mp4');
    expect(parsed?.cardUrl).toBe('https://example.com/p.jpg');
  });

  it('treats a plain URL forced to embed as an iframe', () => {
    const parsed = parseMediaLink('https://example.com/embed/123', 'embed');
    expect(parsed?.kind).toBe('embed');
    expect(parsed?.embedUrl).toBe('https://example.com/embed/123');
    expect(withKind(parseMediaLink('https://example.com/a.jpg')!, 'embed').embedUrl).toBe(
      'https://example.com/a.jpg',
    );
  });
});
