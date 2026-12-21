import { Injectable } from '@angular/core';
import {
  ItemSubmission,
  ItemSubmissionResult,
  StoredItem,
  SubmissionsResponse,
} from '../models/gallery.model';

const LOCAL_KEY = 'contraluz:local-submissions';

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
}
