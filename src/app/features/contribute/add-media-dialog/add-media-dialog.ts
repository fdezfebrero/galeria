import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MediaKind, Photo } from '../../../core/models/photo.model';
import { GalleryStore, normalizeTitle } from '../../../core/services/gallery-store';
import { ParsedMedia, parseMediaLink } from '../../../core/utils/link-parser';

type KindChoice = 'auto' | MediaKind;

interface LinkDraft {
  id: number;
  url: string;
  kind: KindChoice;
}

interface LinkRow {
  link: LinkDraft;
  parsed: ParsedMedia | null;
  error: string | null;
}

const MAX_LINKS = 20;
const MAX_TAGS = 12;

export function parseTagsInput(value: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of value.split(',')) {
    const tag = entry
      .trim()
      .replace(/^#+/, '')
      .replace(/\|/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    if (!tag) continue;
    const key = tag
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

@Component({
  selector: 'app-add-media-dialog',
  imports: [],
  templateUrl: './add-media-dialog.html',
  styleUrl: './add-media-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class AddMediaDialog {
  private readonly store = inject(GalleryStore);

  readonly closed = output<void>();
  readonly added = output<void>();

  private nextLinkId = 1;
  protected readonly links = signal<LinkDraft[]>([
    { id: this.nextLinkId++, url: '', kind: 'auto' },
  ]);
  protected readonly title = signal('');
  protected readonly author = signal('');
  protected readonly location = signal('');
  protected readonly description = signal('');
  protected readonly tags = signal('');

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly success = signal<'added' | null>(null);
  protected readonly attachedTo = signal<string | null>(null);
  protected readonly addedCount = signal(0);
  protected readonly titleFocused = signal(false);
  protected readonly activeSuggestion = signal(-1);
  private suggestionList: Photo[] = [];

  protected readonly linkRows = computed<LinkRow[]>(() =>
    this.links().map((link) => {
      const trimmed = link.url.trim();
      const parsed = parseMediaLink(
        trimmed,
        link.kind === 'auto' ? undefined : (link.kind as MediaKind),
      );
      const error =
        trimmed === ''
          ? null
          : parsed
            ? null
            : 'No es un enlace http(s) válido ni un <iframe> / <video> con src http(s).';
      return { link, parsed, error };
    }),
  );

  protected readonly activeRows = computed(() =>
    this.linkRows().filter((row) => row.link.url.trim() !== ''),
  );
  protected readonly invalidRows = computed(() =>
    this.activeRows().filter((row) => row.parsed === null),
  );

  protected readonly parsedTags = computed(() => parseTagsInput(this.tags()));
  protected readonly tagCountLabel = computed(() => `${this.parsedTags().length} / ${MAX_TAGS}`);

  protected readonly titleError = computed(() =>
    this.title().trim().length > 0 && this.title().trim().length < 2
      ? 'El título debe tener al menos 2 caracteres.'
      : null,
  );

  protected readonly existingFicha = computed(() => {
    const key = normalizeTitle(this.title());
    if (!key) return null;
    return (
      this.store
        .photos()
        .find((photo) => normalizeTitle(photo.title) === key && photo.media.length > 0) ?? null
    );
  });

  protected readonly suggestions = computed<Photo[]>(() => {
    const query = normalizeTitle(this.title());
    const matches = this.store.photos().filter((photo) => {
      const key = normalizeTitle(photo.title);
      if (!key) return false;
      if (!query) return true;
      return key.includes(query) && key !== query;
    });
    return matches.slice(0, 8);
  });

  protected readonly suggestionsOpen = computed(() => {
    const list = this.suggestions();
    this.suggestionList = list;
    return this.titleFocused() && list.length > 0 && this.success() === null;
  });

  protected readonly canSubmit = computed(
    () =>
      !this.submitting() &&
      this.activeRows().length > 0 &&
      this.invalidRows().length === 0 &&
      this.title().trim().length >= 2 &&
      this.description().trim().length <= 500,
  );

  protected readonly maxLinks = MAX_LINKS;

  protected onTitleInput(event: Event): void {
    this.title.set((event.target as HTMLInputElement).value);
    this.activeSuggestion.set(-1);
    this.error.set(null);
  }

  protected onTitleFocus(): void {
    this.titleFocused.set(true);
  }

  protected onTitleBlur(): void {
    this.titleFocused.set(false);
    this.activeSuggestion.set(-1);
  }

  protected onTitleKeydown(event: KeyboardEvent): void {
    const open = this.suggestionsOpen();
    if (!open) return;
    const list = this.suggestionList;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeSuggestion.update((index) => (index + 1) % list.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeSuggestion.update((index) =>
        index <= 0 ? list.length - 1 : (index - 1) % list.length,
      );
    } else if (event.key === 'Enter') {
      const index = this.activeSuggestion();
      if (index >= 0 && index < list.length) {
        event.preventDefault();
        this.chooseSuggestion(list[index]);
      }
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      this.titleFocused.set(false);
      this.activeSuggestion.set(-1);
    }
  }

  protected chooseSuggestion(photo: Photo): void {
    this.title.set(photo.title);
    this.titleFocused.set(false);
    this.activeSuggestion.set(-1);
    this.error.set(null);
  }

  protected onInput(field: 'author' | 'location' | 'description', event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.error.set(null);
    if (field === 'author') this.author.set(value);
    else if (field === 'location') this.location.set(value);
    else this.description.set(value);
  }

  protected onTagsInput(event: Event): void {
    this.tags.set((event.target as HTMLInputElement).value);
    this.error.set(null);
  }

  protected onLinkUrl(id: number, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.error.set(null);
    this.links.update((list) =>
      list.map((link) => (link.id === id ? { ...link, url: value } : link)),
    );
  }

  protected onLinkKind(id: number, event: Event): void {
    const value = (event.target as HTMLSelectElement).value as KindChoice;
    this.error.set(null);
    this.links.update((list) =>
      list.map((link) => (link.id === id ? { ...link, kind: value } : link)),
    );
  }

  protected addLink(): void {
    if (this.links().length >= MAX_LINKS) return;
    this.links.update((list) => [...list, { id: this.nextLinkId++, url: '', kind: 'auto' }]);
  }

  protected removeLink(id: number): void {
    if (this.links().length <= 1) {
      this.links.set([{ id: this.nextLinkId++, url: '', kind: 'auto' }]);
      return;
    }
    this.links.update((list) => list.filter((link) => link.id !== id));
  }

  protected close(): void {
    if (this.submitting()) return;
    this.closed.emit();
  }

  protected onEscape(): void {
    this.close();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.titleError()) {
      this.error.set(this.titleError());
      return;
    }
    const rows = this.activeRows();
    if (rows.length === 0) {
      this.error.set('Añade al menos un enlace.');
      return;
    }
    if (this.invalidRows().length > 0) {
      this.error.set('Revisa los enlaces marcados antes de enviar.');
      return;
    }
    if (!this.canSubmit()) {
      this.error.set('Revisa los campos antes de enviar la tarjeta.');
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    const target = this.existingFicha();
    const fichaTitle = target ? target.title : this.title().trim();
    this.attachedTo.set(target ? target.title : null);
    this.addedCount.set(rows.length);

    try {
      for (const row of rows) {
        const media = row.parsed!;
        await this.store.submitItem({
          type: 'item',
          url: row.link.url.trim(),
          kind: media.kind,
          title: fichaTitle,
          description: this.description().trim(),
          author: this.author().trim(),
          location: this.location().trim(),
          tags: this.parsedTags(),
        });
      }
      this.success.set('added');
      this.added.emit();
    } catch (err) {
      this.error.set(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo enviar el enlace. Inténtalo de nuevo.',
      );
    } finally {
      this.submitting.set(false);
    }
  }

  protected addAnother(): void {
    this.resetForm();
  }

  protected finish(): void {
    this.added.emit();
    this.closed.emit();
  }

  private resetForm(): void {
    this.links.set([{ id: this.nextLinkId++, url: '', kind: 'auto' }]);
    this.title.set('');
    this.author.set('');
    this.location.set('');
    this.description.set('');
    this.tags.set('');
    this.error.set(null);
    this.success.set(null);
    this.attachedTo.set(null);
    this.addedCount.set(0);
    this.titleFocused.set(false);
    this.activeSuggestion.set(-1);
  }
}
