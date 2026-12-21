import { MediaKind } from '../models/photo.model';

export interface ParsedMedia {
  kind: MediaKind;
  /** Human label of where the link comes from. */
  providerLabel: string;
  thumbUrl: string;
  cardUrl: string;
  fullUrl: string;
  videoUrl?: string;
  embedUrl?: string;
  durationLabel?: string;
}

const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif|bmp|svg)(?:[?#].*)?$/i;
const VIDEO_EXTENSIONS = /\.(mp4|m4v|webm|mov|ogv|ogg)(?:[?#].*)?$/i;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);

function youtubeId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return /^[\w-]{6,}$/.test(id) ? id : null;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] === 'watch') return url.searchParams.get('v');
  if (['shorts', 'live', 'embed', 'v'].includes(segments[0])) return segments[1] ?? null;
  return null;
}

function vimeoId(url: URL): string | null {
  const segments = url.pathname.split('/').filter(Boolean);
  if (url.hostname.toLowerCase() === 'player.vimeo.com') {
    const index = segments.indexOf('video');
    return index >= 0 ? (segments[index + 1] ?? null) : null;
  }
  const id = segments.find((segment) => /^\d+$/.test(segment));
  return id ?? null;
}

function decodeAttr(value: string): string {
  return value.replace(/&amp;/g, '&').trim();
}

function attrValue(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value ? decodeAttr(value) : null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Src of a pasted `<iframe>` snippet, or null when there is no iframe. */
export function extractIframeSrc(raw: string): string | null {
  const match = raw.match(/<iframe\b[^>]*>/i);
  if (!match) return null;
  return attrValue(match[0], 'src');
}

export interface VideoTagInfo {
  src: string;
  poster?: string;
}

/** Src (and poster) of a pasted `<video>` snippet, or null when there is no video tag. */
export function extractVideoTag(raw: string): VideoTagInfo | null {
  const open = raw.match(/<video\b[^>]*>/i);
  if (!open) return null;
  let src = attrValue(open[0], 'src');
  const poster = attrValue(open[0], 'poster') ?? undefined;
  if (!src) {
    const source = raw.match(/<source\b[^>]*>/i);
    if (source) src = attrValue(source[0], 'src');
  }
  return src ? { src, poster } : null;
}

function htmlEmbed(raw: string, forcedKind?: MediaKind): ParsedMedia | null {
  const iframeSrc = extractIframeSrc(raw);
  if (iframeSrc !== null) {
    if (!isHttpUrl(iframeSrc)) return null;
    const base: ParsedMedia = {
      kind: 'embed',
      providerLabel: 'Iframe',
      thumbUrl: iframeSrc,
      cardUrl: iframeSrc,
      fullUrl: iframeSrc,
      embedUrl: iframeSrc,
    };
    return forcedKind ? withKind(base, forcedKind) : base;
  }

  const video = extractVideoTag(raw);
  if (video) {
    if (!isHttpUrl(video.src)) return null;
    const image = video.poster && isHttpUrl(video.poster) ? video.poster : video.src;
    const base: ParsedMedia = {
      kind: 'video',
      providerLabel: 'Vídeo HTML',
      thumbUrl: image,
      cardUrl: image,
      fullUrl: video.src,
      videoUrl: video.src,
    };
    return forcedKind ? withKind(base, forcedKind) : base;
  }

  return null;
}

/** Detect what a pasted link or embed snippet (`<iframe>`, `<video>`) points to. */
export function parseMediaLink(raw: string, forcedKind?: MediaKind): ParsedMedia | null {
  const trimmed = raw.trim();
  if (trimmed.includes('<')) {
    const html = htmlEmbed(trimmed, forcedKind);
    if (html || /<(iframe|video)\b/i.test(trimmed)) return html;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname.toLowerCase();

  if (host === 'youtu.be' || YOUTUBE_HOSTS.has(host)) {
    const id = youtubeId(url);
    if (id) {
      const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
      return {
        kind: 'video',
        providerLabel: 'YouTube',
        thumbUrl: thumb,
        cardUrl: thumb,
        fullUrl: thumb,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      };
    }
  }

  if (VIMEO_HOSTS.has(host)) {
    const id = vimeoId(url);
    if (id) {
      const thumb = `https://vumbnail.com/${id}.jpg`;
      return {
        kind: 'video',
        providerLabel: 'Vimeo',
        thumbUrl: thumb,
        cardUrl: thumb,
        fullUrl: thumb,
        embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1`,
      };
    }
  }

  const href = url.toString();
  const same = { thumbUrl: href, cardUrl: href, fullUrl: href };

  if (forcedKind === 'embed') {
    return { kind: 'embed', providerLabel: 'Iframe', ...same, embedUrl: href };
  }

  if (VIDEO_EXTENSIONS.test(url.pathname)) {
    return { kind: 'video', providerLabel: 'Vídeo directo', ...same, videoUrl: href };
  }

  if (IMAGE_EXTENSIONS.test(url.pathname)) {
    return { kind: 'photo', providerLabel: 'Imagen directa', ...same };
  }

  if (forcedKind === 'video') {
    return { kind: 'video', providerLabel: 'Vídeo directo', ...same, videoUrl: href };
  }

  return { kind: 'photo', providerLabel: 'Imagen', ...same };
}

/** Re-wrap a parsed link forcing the user-chosen media kind. */
export function withKind(parsed: ParsedMedia, kind: MediaKind): ParsedMedia {
  if (parsed.kind === kind) return parsed;
  if (kind === 'photo') {
    const { videoUrl: _videoUrl, embedUrl: _embedUrl, ...rest } = parsed;
    return { ...rest, kind: 'photo' };
  }
  if (kind === 'embed') {
    const embedUrl = parsed.embedUrl ?? parsed.fullUrl;
    return {
      ...parsed,
      kind: 'embed',
      providerLabel: parsed.embedUrl ? parsed.providerLabel : 'Iframe',
      thumbUrl: parsed.thumbUrl,
      cardUrl: parsed.cardUrl,
      fullUrl: parsed.fullUrl,
      embedUrl,
    };
  }
  if (parsed.embedUrl) return { ...parsed, kind: 'video' };
  return { ...parsed, kind: 'video', videoUrl: parsed.fullUrl };
}
