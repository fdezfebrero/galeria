export type MediaKind = 'photo' | 'video' | 'embed';

export interface PhotoMedia {
  id: string;
  kind: MediaKind;
  thumbUrl: string;
  cardUrl: string;
  fullUrl: string;
  durationLabel?: string;
  dimensions?: string;
  videoUrl?: string;
  embedUrl?: string;
  sourceUrl?: string;
}

export interface PhotoComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface Photo {
  id: string;
  kind: MediaKind;
  title: string;
  description: string;
  author: string;
  location: string;
  tags: string[];
  comments: PhotoComment[];
  date: string;
  camera: string;
  category: string;
  color: string;
  thumbUrl: string;
  cardUrl: string;
  fullUrl: string;
  durationLabel?: string;
  dimensions?: string;
  videoUrl?: string;
  embedUrl?: string;
  sourceUrl?: string;
  /** All media attached to this card, newest first. */
  media: PhotoMedia[];
}

export interface PhotoPage {
  items: Photo[];
  nextCursor?: string | null;
  hasMore: boolean;
}

export interface PhotoSource {
  getPage(request: { cursor?: string | null; limit: number }): Promise<PhotoPage>;
  getById(id: string): Promise<Photo | null>;
}
