import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { GalleryStore, normalizeTitle } from '../../../core/services/gallery-store';
import { MediaKind } from '../../../core/models/photo.model';
import { parseMediaLink, withKind } from '../../../core/utils/link-parser';

type KindChoice = 'auto' | MediaKind;

@Component({
  selector: 'app-add-media-dialog',
  imports: [],
  templateUrl: './add-media-dialog.html',
  styleUrl: './add-media-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
})
export class AddMediaDialog {
  private readonly store = inject(GalleryStore);

  readonly closed = output<void>();
  readonly added = output<void>();

  protected readonly url = signal('');
  protected readonly kindChoice = signal<KindChoice>('auto');
  protected readonly title = signal('');
  protected readonly author = signal('');
  protected readonly location = signal('');
  protected readonly description = signal('');

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly success = signal<'added' | null>(null);
  protected readonly attachedTo = signal<string | null>(null);

  protected readonly parsed = computed(() => parseMediaLink(this.url()));
  protected readonly effectiveMedia = computed(() => {
    const parsed = this.parsed();
    if (!parsed) return null;
    const choice = this.kindChoice();
    return choice === 'auto' ? parsed : withKind(parsed, choice);
  });
  protected readonly urlTouched = signal(false);
  protected readonly urlError = computed(() => {
    if (!this.urlTouched() && this.url().trim() === '') return null;
    if (this.url().trim() === '') return 'Pega un enlace http(s) o un código <iframe> / <video>.';
    return this.parsed()
      ? null
      : 'No es un enlace http(s) válido ni un <iframe> / <video> con src http(s).';
  });
  protected readonly existingFicha = computed(() => {
    const key = normalizeTitle(this.title());
    if (!key) return null;
    return (
      this.store
        .photos()
        .find((photo) => normalizeTitle(photo.title) === key && photo.media.length > 0) ?? null
    );
  });

  protected readonly titleError = computed(() =>
    this.title().trim().length > 0 && this.title().trim().length < 2
      ? 'El título debe tener al menos 2 caracteres.'
      : null,
  );
  protected readonly canSubmit = computed(
    () =>
      !this.submitting() &&
      this.parsed() !== null &&
      this.title().trim().length >= 2 &&
      this.description().trim().length <= 500,
  );

  protected onInput(
    field: 'url' | 'title' | 'author' | 'location' | 'description',
    event: Event,
  ): void {
    const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.error.set(null);
    if (field === 'url') {
      this.urlTouched.set(true);
      this.url.set(value);
    } else if (field === 'title') {
      this.title.set(value);
    } else if (field === 'author') {
      this.author.set(value);
    } else if (field === 'location') {
      this.location.set(value);
    } else {
      this.description.set(value);
    }
  }

  protected onKindChange(event: Event): void {
    this.kindChoice.set((event.target as HTMLSelectElement).value as KindChoice);
  }

  protected close(): void {
    if (this.submitting()) return;
    this.closed.emit();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.urlTouched.set(true);
    const media = this.effectiveMedia();
    if (!media || !this.canSubmit()) {
      this.error.set(
        this.urlError() ?? this.titleError() ?? 'Revisa los campos antes de enviar la tarjeta.',
      );
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    const target = this.existingFicha();
    this.attachedTo.set(target ? target.title : null);
    try {
      await this.store.submitItem({
        type: 'item',
        url: this.url().trim(),
        kind: media.kind,
        title: this.title().trim(),
        description: this.description().trim(),
        author: this.author().trim(),
        location: this.location().trim(),
      });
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
    this.url.set('');
    this.kindChoice.set('auto');
    this.title.set('');
    this.author.set('');
    this.location.set('');
    this.description.set('');
    this.urlTouched.set(false);
    this.error.set(null);
    this.success.set(null);
    this.attachedTo.set(null);
  }

  protected finish(): void {
    this.added.emit();
    this.closed.emit();
  }
}
