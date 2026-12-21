import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Photo } from '../../../core/models/photo.model';

@Component({
  selector: 'app-photo-card',
  imports: [RouterLink, DatePipe],
  templateUrl: './photo-card.html',
  styleUrl: './photo-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoCard {
  readonly photo = input.required<Photo>();

  protected readonly isVideo = computed(() => this.photo().kind === 'video');
  protected readonly isEmbed = computed(() => this.photo().kind === 'embed');
  protected readonly isPlayable = computed(() => this.isVideo() || this.isEmbed());
  protected readonly isLoaded = signal(false);
  protected readonly hasFailed = signal(false);

  protected markLoaded(): void {
    this.isLoaded.set(true);
  }

  protected markFailed(): void {
    this.hasFailed.set(true);
  }
}
