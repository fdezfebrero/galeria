import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { EmptyPhotoSource } from './core/data/empty-photo.source';
import { PHOTO_SOURCE } from './core/tokens/photo-source.token';
import { routes } from './app.routes';

registerLocaleData(localeEs);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: LOCALE_ID, useValue: 'es-ES' },
    // The bundled source is empty: cards come from community links.
    { provide: PHOTO_SOURCE, useFactory: () => new EmptyPhotoSource() },
  ],
};
