import { MediaKind, PhotoComment } from './photo.model';

export interface StoredItem {
  id: string;
  url: string;
  kind: MediaKind;
  title: string;
  description: string;
  author: string;
  location: string;
  tags?: string[];
  comments?: PhotoComment[];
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

export interface CommentSubmission {
  type: 'comment';
  ficha: string;
  author?: string;
  text: string;
}

export interface CommentSubmissionResult {
  comment: PhotoComment;
  comments: PhotoComment[];
}

export interface SubmissionsResponse {
  items: StoredItem[];
}

export interface ItemSubmissionResult {
  item: StoredItem;
}
