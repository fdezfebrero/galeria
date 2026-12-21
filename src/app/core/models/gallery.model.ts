import { MediaKind } from './photo.model';

export interface StoredItem {
  id: string;
  url: string;
  kind: MediaKind;
  title: string;
  description: string;
  author: string;
  location: string;
  tags?: string[];
  createdAt: string;
}

export interface ItemSubmission {
  type: 'item';
  url: string;
  kind: MediaKind;
  title: string;
  description?: string;
  author?: string;
  location?: string;
  tags?: string[];
}

export interface SubmissionsResponse {
  items: StoredItem[];
}

export interface ItemSubmissionResult {
  item: StoredItem;
}
