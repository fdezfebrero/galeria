# Contraluz — galería infinita

Galería de fotografías y vídeos hecha con **Angular 22** (standalone, signals, zoneless, control flow `@if`/`@for`).

- Rejilla de tarjetas con efecto de magnificación radial alrededor del puntero (desactivado en táctil y con `prefers-reduced-motion`).
- Cabecera fija con buscador instantáneo (filtra por título, autor, lugar, categoría, descripción y tipo; ignora acentos y mayúsculas).
- Visor a pantalla completa en `/foto/:id` con navegación por teclado (`Esc`, `←`, `→`), swipe, miniaturas y soporte de imágenes, vídeos (siempre en `<iframe>`), YouTube/Vimeo y códigos `<iframe>` o `<video>` pegados tal cual.
- Botón «Añadir enlace»: pega una URL (imagen, vídeo, YouTube, Vimeo), un `<iframe>` o un `<video>` HTML. Los envíos con el mismo título (sin distinguir mayúsculas ni acentos) se agrupan como medios de una misma ficha; si el título es nuevo se crea una tarjeta.
- **Sin fotos incluidas**: la fuente local `EmptyPhotoSource` no devuelve elementos; las tarjetas salen de los enlaces enviados por la comunidad.

## Datos y almacenamiento

- `PhotoSource` (`src/app/core/tokens/photo-source.token.ts`) define la fuente de fotos; en `app.config.ts` se inyecta `EmptyPhotoSource`.
- `GalleryStore` combina la fuente local con las fichas de `SubmissionApi` → `GET/POST /api/submissions`.
- En producción cada ficha es un archivo Markdown en `fichas/<slug>.md` del repo GitHub `fdezfebrero/galeria` (rama `main`), usando la plantilla `fichas/_plantilla.md`: frontmatter YAML con datos de la persona y lista `enlaces` (fotos, vídeos, iframes), más secciones de Datos, Biografía, Enlaces y Fuentes.
- `api/submissions.js` lee todas las fichas (`GET`) y, al añadir un enlace (`POST`), crea la ficha o añade el enlace a la existente con el mismo título (actualiza el `.md` vía API de GitHub). Variables en Vercel: `GITHUB_TOKEN` (Contents read & write), `GITHUB_REPO` (`fdezfebrero/galeria`) y `GITHUB_BRANCH` (`main`).
- En localhost (`localhost`/`127.0.0.1`) los envíos se guardan en `localStorage` bajo la clave `contraluz:local-submissions`.
- Validación del servidor: URL `http(s)` válida (≤ 2048) o código `<iframe>`/`<video>` con `src` `http(s)` (≤ 4096), `kind` `photo`/`video`/`embed`, título 2–120, descripción ≤ 500, autor ≤ 80, lugar ≤ 120.

## Desarrollo

```bash
npm install
npm start          # http://localhost:4200
npm test           # vitest
npm run build      # producción
```

## Estructura

```
api/
  submissions.js                 API items-only sobre Redis (Upstash/KV REST)
src/app/
  app.config.ts                  providers (router, locale es-ES, PHOTO_SOURCE vacío)
  app.routes.ts                  '' → GalleryPage (hija foto/:id) + foto/:id + wildcard
  core/
    models/photo.model.ts        Photo, PhotoPage, PhotoSource
    models/gallery.model.ts      StoredItem, ItemSubmission, respuestas de la API
    tokens/photo-source.token.ts PHOTO_SOURCE
    data/empty-photo.source.ts   fuente vacía
    utils/link-parser.ts         detección de imagen/vídeo/YouTube/Vimeo
    services/submission-api.ts   cliente de la API con fallback a localStorage
    services/gallery-store.ts    estado de la galería y de los envíos
  features/gallery/
    gallery-page.*               rejilla, buscador, magnificación radial, estados
    photo-card/                  tarjeta con cara de foto y cara de información
  features/viewer/photo-viewer.* visor a pantalla completa
  features/contribute/add-media-dialog/*  diálogo para añadir enlaces
```

## Despliegue

Desplegado en Vercel: https://galeria-infinita.vercel.app

- `vercel.json`: build `npm run build`, salida `dist/galeria-infinita/browser`, `npm ci` y rewrite SPA `/(.*)` → `/index.html`.
- Node 24 fijado en `package.json` (`engines`) y `.nvmrc`.
