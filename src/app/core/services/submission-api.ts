import { Injectable } from '@angular/core';
import {
  CommentSubmission,
  CommentSubmissionResult,
  ItemSubmission,
  ItemSubmissionResult,
  StoredItem,
  SubmissionsResponse,
} from '../models/gallery.model';

const LOCAL_KEY = 'contraluz:local-submissions';

function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export class SubmissionError extends Error {}

function isLocalhost(): boolean {
  const host = typeof location !== 'undefined' ? location.hostname : '';
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function localItems(): StoredItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as StoredItem[]) : [];
  } catch {
    return [];
  }
}

function saveLocalItems(items: StoredItem[]): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(items.slice(0, 1000)));
  } catch {
    // Storage full or blocked: the card still shows for the current session.
  }
}

/** Talks to `/api/submissions`; on localhost it emulates the API with localStorage. */
@Injectable({ providedIn: 'root' })
export class SubmissionApi {
  async list(): Promise<StoredItem[]> {
    if (isLocalhost()) return localItems();
    try {
      const response = await fetch('/api/submissions', { headers: { Accept: 'application/json' } });
      if (!response.ok) return [];
      const data = (await response.json()) as SubmissionsResponse;
      return Array.isArray(data.items) ? data.items : [];
    } catch {
      return [];
    }
  }

  async submit(input: ItemSubmission): Promise<ItemSubmissionResult> {
    if (isLocalhost()) {
      const item: StoredItem = {
        id: crypto.randomUUID(),
        url: input.url,
        kind: input.kind,
        title: input.title,
        description: input.description ?? '',
        author: input.author ?? '',
        location: input.location ?? '',
        tags: input.tags ?? [],
        createdAt: new Date().toISOString(),
      };
      saveLocalItems([item, ...localItems()]);
      return { item };
    }

    let response: Response;
    try {
      response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(input),
      });
    } catch {
      throw new SubmissionError('No se pudo conectar con el servidor. Inténtalo de nuevo.');
    }

    const data = (await response.json().catch(() => null)) as
      (ItemSubmissionResult & { error?: string }) | null;
    if (!response.ok || !data?.item) {
      throw new SubmissionError(data?.error ?? 'No se pudo enviar el enlace. Inténtalo de nuevo.');
    }
    return { item: data.item };
  }

  async submitComment(input: CommentSubmission): Promise<CommentSubmissionResult> {
    if (isLocalhost()) {
      const items = localItems();
      const key = normalizeTitle(input.ficha);
      if (!items.some((item) => normalizeTitle(item.title) === key)) {
        throw new SubmissionError('No existe la ficha en la que quieres comentar.');
      }
      const existing = items.find((item) => (item.comments?.length ?? 0) > 0)?.comments ?? [];
      const comment = {
        id: crypto.randomUUID(),
        author: input.author?.trim() || 'Anónimo',
        text: input.text.trim(),
        createdAt: new Date().toISOString(),
      };
      const comments = [...existing, comment];
      saveLocalItems(
        items.map((item) => (normalizeTitle(item.title) === key ? { ...item, comments } : item)),
      );
      return { comment, comments };
    }

    let response: Response;
    try {
      response = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(input),
      });
    } catch {
      throw new SubmissionError('No se pudo conectar con el servidor. Inténtalo de nuevo.');
    }

    const data = (await response.json().catch(() => null)) as
      (CommentSubmissionResult & { error?: string }) | null;
    if (!response.ok || !data?.comment || !data.comments) {
      throw new SubmissionError(
        data?.error ?? 'No se pudo publicar el comentario. Inténtalo de nuevo.',
      );
    }
    return { comment: data.comment, comments: data.comments };
  }
}
