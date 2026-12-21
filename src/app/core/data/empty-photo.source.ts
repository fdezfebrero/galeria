import { PhotoPage, PhotoSource } from '../models/photo.model';

/** No bundled photos: the gallery only shows what the community submits. */
export class EmptyPhotoSource implements PhotoSource {
  async getPage(): Promise<PhotoPage> {
    return { items: [], nextCursor: null, hasMore: false };
  }

  async getById(): Promise<null> {
    return null;
  }
}
