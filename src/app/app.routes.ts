import { Routes } from '@angular/router';
import { GalleryPage } from './features/gallery/gallery-page';

export const routes: Routes = [
  {
    path: '',
    component: GalleryPage,
    children: [
      {
        // Rendered as a fullscreen overlay on top of the gallery (child outlet).
        path: 'foto/:id',
        loadComponent: () => import('./features/viewer/photo-viewer').then((m) => m.PhotoViewer),
      },
    ],
  },
  {
    path: 'foto/:id',
    loadComponent: () => import('./features/viewer/photo-viewer').then((m) => m.PhotoViewer),
  },
  { path: '**', redirectTo: '' },
];
