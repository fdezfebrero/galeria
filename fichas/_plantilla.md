---
# Identificador único de la ficha (minúsculas, sin acentos, con guiones).
id: nombre-de-la-persona
# Nombre visible en la tarjeta y en la cabecera del visor.
nombre: Nombre de la persona
# Variantes del nombre, apodos o nombres artísticos.
alias: []
# Categoría que se muestra en la etiqueta de la tarjeta.
categoria: Comunidad
# Frase corta (máx. 500 caracteres) que resume quién es.
descripcion: Descripción breve de la persona.
# Autor o fuente de la ficha (opcional).
autor: ""
# Lugar principal asociado a la persona (opcional).
lugar: ""
# Color de respaldo de la tarjeta en formato hexadecimal.
color: "#7d8ea0"
# Fecha de alta en la galería (ISO 8601).
fecha: 2026-01-01T00:00:00.000Z
# Etiquetas libres para búsquedas y filtros.
etiquetas: []
# TODOS los medios de la ficha. El primero es el que se muestra como portada.
# tipo: foto | video | embed
# - foto:   url = enlace directo a la imagen
# - video:  url = mp4/webm/mov, YouTube o Vimeo (se reproduce en iframe)
# - embed:  url = enlace del iframe o código <iframe> / <video> HTML
enlaces:
  - tipo: foto
    url: https://example.com/fotos/retrato.jpg
    titulo: Retrato
    poster: ""
    fuente: ""
  - tipo: video
    url: https://www.youtube.com/watch?v=XXXXXXXXXXX
    titulo: Entrevista
    poster: ""
    fuente: YouTube
  - tipo: embed
    url: https://example.com/embed/123
    titulo: Vídeo incrustado
    poster: https://example.com/poster.jpg
    fuente: ""
---

# Nombre de la persona

> Descripción breve de la persona en una o dos frases.

## Datos personales

| Campo | Valor |
| --- | --- |
| Nombre completo | |
| Alias / nombre artístico | |
| Fecha de nacimiento | |
| Lugar de nacimiento | |
| Nacionalidad | |
| Residencia | |
| Ocupación | |
| Años activa | |
| Agencia / representante | |
| Altura | |
| Medidas | |
| Etiquetas | |

## Biografía

Biografía ampliada de la persona: trayectoria, hitos y contexto. Sin límite de extensión.

## Enlaces

Todos los medios de la ficha, agrupados por tipo (deben coincidir con la lista
`enlaces` del frontmatter; el frontmatter es la fuente de verdad para la app).

### Fotos

- [Retrato](https://example.com/fotos/retrato.jpg)

### Vídeos

- [Entrevista](https://www.youtube.com/watch?v=XXXXXXXXXXX) — YouTube

### Iframes / embeds

- [Vídeo incrustado](https://example.com/embed/123)

## Fuentes

- [Wikipedia](https://es.wikipedia.org/wiki/Nombre_de_la_persona)
- [Sitio oficial](https://example.com)
