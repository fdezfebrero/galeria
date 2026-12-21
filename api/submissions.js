const DEFAULT_REPO = process.env.GITHUB_REPO || 'fdezfebrero/galeria';
const DEFAULT_BRANCH = process.env.GITHUB_BRANCH || 'main';
const FICHAS_DIR = process.env.FICHAS_DIR || 'fichas';
const API = 'https://api.github.com';
const MAX_ENLACES = 200;

function githubConfig() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  return token ? { token, repo: DEFAULT_REPO, branch: DEFAULT_BRANCH } : null;
}

async function github(path, options = {}) {
  const config = githubConfig();
  if (!config) throw new Error('no-token');
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${config.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'contraluz-galeria',
      ...(options.headers || {}),
    },
  });
  return response;
}

function slugify(value) {
  return (
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || `ficha-${Date.now()}`
  );
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanTags(value) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const seen = new Set();
  const tags = [];
  for (const entry of raw) {
    const tag = cleanText(
      String(entry == null ? '' : entry)
        .trim()
        .replace(/^#+/, '')
        .replace(/\|/g, ''),
      24,
    );
    if (!tag) continue;
    const key = tag
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  return tags;
}

function yaml(value) {
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[${value.map((entry) => JSON.stringify(String(entry))).join(', ')}]`;
  }
  return JSON.stringify(value == null ? '' : String(value));
}

function parseScalar(raw) {
  const value = raw.trim();
  if (value === '' || value === '~' || value === 'null') return '';
  if (value === '[]') return [];
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((entry) => parseScalar(entry))
      .filter((entry) => entry !== '');
  }
  return value;
}

const FIELDS = [
  'id',
  'nombre',
  'alias',
  'categoria',
  'descripcion',
  'autor',
  'lugar',
  'color',
  'fecha',
  'etiquetas',
];
const ENLACE_FIELDS = ['tipo', 'url', 'titulo', 'poster', 'fuente'];
const KINDS = new Set(['photo', 'video', 'embed']);

function parseFichaFile(md) {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const [, frontmatter, body] = match;
  const fields = {};
  const enlaces = [];
  const comentarios = [];
  let current = null;
  let block = null;

  for (const line of frontmatter.split(/\r?\n/)) {
    if (block) {
      const dash = line.match(/^\s*-\s+([A-Za-z_]+)\s*:\s*(.*)$/);
      const prop = line.match(/^\s+([A-Za-z_]+)\s*:\s*(.*)$/);
      if (dash) {
        if (block === 'enlaces') {
          current = { tipo: '', url: '', titulo: '', poster: '', fuente: '' };
          enlaces.push(current);
        } else {
          current = { autor: '', texto: '', fecha: '' };
          comentarios.push(current);
        }
        current[dash[1]] = parseScalar(dash[2]);
        continue;
      }
      if (prop && current) {
        current[prop[1]] = parseScalar(prop[2]);
        continue;
      }
      if (line.trim() === '') continue;
      block = null;
      current = null;
    }
    const pair = line.match(/^([A-Za-z_]+)\s*:\s*(.*)$/);
    if (!pair) continue;
    if (pair[1] === 'enlaces' || pair[1] === 'comentarios') {
      if (pair[2].trim().startsWith('[')) {
        if (pair[1] === 'comentarios') fields.comentarios = [];
        continue;
      }
      block = pair[1];
      current = null;
      continue;
    }
    fields[pair[1]] = parseScalar(pair[2]);
  }

  return { fields, enlaces, comentarios, body: body || '', frontmatter };
}

function validEnlace(enlace) {
  if (!enlace || typeof enlace !== 'object') return null;
  const tipo = KINDS.has(enlace.tipo) ? enlace.tipo : 'photo';
  const url = typeof enlace.url === 'string' ? enlace.url.trim() : '';
  if (!url) return null;
  return {
    tipo,
    url,
    titulo: cleanText(enlace.titulo, 120),
    poster: typeof enlace.poster === 'string' ? enlace.poster.trim() : '',
    fuente: cleanText(enlace.fuente, 80),
  };
}

function serializeEnlaces(enlaces) {
  const lines = ['enlaces:'];
  for (const enlace of enlaces.slice(0, MAX_ENLACES)) {
    lines.push(`  - tipo: ${yaml(enlace.tipo)}`);
    lines.push(`    url: ${yaml(enlace.url)}`);
    lines.push(`    titulo: ${yaml(enlace.titulo)}`);
    lines.push(`    poster: ${yaml(enlace.poster)}`);
    lines.push(`    fuente: ${yaml(enlace.fuente)}`);
  }
  if (enlaces.length === 0) lines.push('  []');
  return lines.join('\n');
}

function linksSection(enlaces) {
  const groups = [
    { tipo: 'photo', title: '### Fotos' },
    { tipo: 'video', title: '### Vídeos' },
    { tipo: 'embed', title: '### Iframes / embeds' },
  ];
  const chunks = ['## Enlaces', ''];
  for (const group of groups) {
    const entries = enlaces.filter((enlace) => enlace.tipo === group.tipo);
    if (entries.length === 0) continue;
    chunks.push(group.title, '');
    for (const enlace of entries) {
      const title = enlace.titulo || 'Enlace';
      if (enlace.url.startsWith('<')) {
        chunks.push(`- **${title}** — embed HTML:`);
        chunks.push('');
        chunks.push('```html');
        chunks.push(enlace.url);
        chunks.push('```');
      } else {
        chunks.push(`- [${title}](${enlace.url})${enlace.fuente ? ` — ${enlace.fuente}` : ''}`);
      }
    }
    chunks.push('');
  }
  if (enlaces.length === 0) chunks.push('- (sin enlaces todavía)', '');
  return chunks.join('\n').trimEnd();
}

function serializeComentarios(comentarios) {
  if (comentarios.length === 0) return 'comentarios: []';
  const lines = ['comentarios:'];
  for (const comentario of comentarios) {
    lines.push(`  - autor: ${yaml(comentario.autor)}`);
    lines.push(`    texto: ${yaml(comentario.texto)}`);
    lines.push(`    fecha: ${yaml(comentario.fecha)}`);
  }
  return lines.join('\n');
}

function commentsSection(comentarios) {
  const chunks = ['## Comentarios', ''];
  if (comentarios.length === 0) {
    chunks.push('- (sin comentarios todavía)', '');
  } else {
    for (const comentario of comentarios) {
      chunks.push(
        `- **${comentario.autor || 'Anónimo'}** (${comentario.fecha}): ${comentario.texto}`,
      );
    }
    chunks.push('');
  }
  return chunks.join('\n').trimEnd();
}

function publicComments(slug, comentarios) {
  return comentarios.map((comentario, index) => ({
    id: `${slug}--c${index}`,
    author: cleanText(comentario.autor, 60) || 'Anónimo',
    text: cleanText(comentario.texto, 1000),
    createdAt:
      typeof comentario.fecha === 'string' && comentario.fecha
        ? comentario.fecha
        : new Date().toISOString(),
  }));
}

function renderFicha({
  nombre,
  descripcion,
  autor,
  lugar,
  etiquetas,
  slug,
  fecha,
  enlaces,
  comentarios = [],
}) {
  const frontmatter = [
    '---',
    `id: ${yaml(slug)}`,
    `nombre: ${yaml(nombre)}`,
    'alias: []',
    'categoria: "Comunidad"',
    `descripcion: ${yaml(descripcion)}`,
    `autor: ${yaml(autor)}`,
    `lugar: ${yaml(lugar)}`,
    'color: "#7d8ea0"',
    `fecha: ${yaml(fecha)}`,
    `etiquetas: ${yaml(etiquetas)}`,
    serializeEnlaces(enlaces),
    serializeComentarios(comentarios),
    '---',
  ].join('\n');

  const body = `# ${nombre}

> ${descripcion || 'Descripción pendiente.'}

## Datos personales

| Campo | Valor |
| --- | --- |
| Nombre completo | ${nombre} |
| Alias / nombre artístico | |
| Fecha de nacimiento | |
| Lugar de nacimiento | ${lugar} |
| Nacionalidad | |
| Residencia | |
| Ocupación | |
| Años activa | |
| Agencia / representante | |
| Altura | |
| Medidas | |
| Etiquetas | ${etiquetas.join(', ')} |

## Biografía

Biografía pendiente de completar.

${linksSection(enlaces)}

${commentsSection(comentarios)}

## Fuentes

- (pendiente)
`;

  return `${frontmatter}\n\n${body}`;
}

function replaceEnlaces(frontmatter, enlaces) {
  const lines = frontmatter.split(/\r?\n/);
  const start = lines.findIndex((line) => /^enlaces\s*:/.test(line));
  const block = serializeEnlaces(enlaces).split('\n');
  if (start === -1) return [...lines, ...block].join('\n');
  let end = start + 1;
  while (end < lines.length && (/^\s/.test(lines[end]) || lines[end].trim() === '')) end += 1;
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join('\n');
}

function replaceComentarios(frontmatter, comentarios) {
  const lines = frontmatter.split(/\r?\n/);
  const start = lines.findIndex((line) => /^comentarios\s*:/.test(line));
  const block = serializeComentarios(comentarios).split('\n');
  if (start === -1) return [...lines, ...block].join('\n');
  let end = start + 1;
  while (end < lines.length && (/^\s/.test(lines[end]) || lines[end].trim() === '')) end += 1;
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join('\n');
}

function updateFichaComment(md, comentarios) {
  const parsed = parseFichaFile(md);
  if (!parsed) return null;
  const frontmatter = replaceComentarios(parsed.frontmatter, comentarios);
  const body = replaceSection(parsed.body, '## Comentarios', commentsSection(comentarios));
  return `---\n${frontmatter}\n---\n\n${body}`.trimEnd().concat('\n');
}

function replaceSection(body, heading, content) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return `${body.trimEnd()}\n\n${content}\n`;
  let end = start + 1;
  while (end < lines.length && !/^##\s/.test(lines[end])) end += 1;
  return [...lines.slice(0, start), ...content.split('\n'), '', ...lines.slice(end)]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
    .concat('\n');
}

function updateFicha(
  md,
  { nombre, descripcion, autor, lugar, etiquetas, enlaces, newEnlace, tone },
) {
  const parsed = parseFichaFile(md);
  if (!parsed) return null;
  const merged = [newEnlace, ...parsed.enlaces.filter((enlace) => enlace.url !== newEnlace.url)];
  let frontmatter = replaceEnlaces(parsed.frontmatter, merged);

  for (const [key, value] of [
    ['descripcion', descripcion],
    ['autor', autor],
    ['lugar', lugar],
  ]) {
    if (!value) continue;
    const line = new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm');
    const found = frontmatter.match(line);
    if (found && parseScalar(found[1]) === '') {
      frontmatter = frontmatter.replace(line, `${key}: ${yaml(value)}`);
    }
  }

  const tagsLine = new RegExp('^etiquetas\\s*:\\s*(.*)$', 'm');
  const tagsBlock = `etiquetas: ${yaml(etiquetas)}`;
  if (tagsLine.test(frontmatter)) {
    frontmatter = frontmatter.replace(tagsLine, () => tagsBlock);
  } else {
    frontmatter = frontmatter.replace(/^enlaces\s*:/m, (line) => `${tagsBlock}\n${line}`);
  }

  let body = replaceSection(parsed.body, '## Enlaces', linksSection(merged));
  const tagCells = etiquetas.join(', ');
  body = body.replace(/^\| Etiquetas \|.*\|$/m, () => `| Etiquetas | ${tagCells} |`);

  return `---\n${frontmatter}\n---\n\n${body}`.trimEnd().concat('\n');
}

function validate(body) {
  if (!body || typeof body !== 'object') return { error: 'Cuerpo inválido.' };

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const kind = KINDS.has(body.kind) ? body.kind : null;
  if (!kind) return { error: 'El tipo debe ser foto, vídeo o iframe.' };

  const hasHtml = rawUrl.startsWith('<');
  let target = rawUrl;
  if (hasHtml) {
    if (rawUrl.length > 4096) return { error: 'El código embed es demasiado largo.' };
    const tag = rawUrl.match(/<(iframe|video)\b[^>]*>/i);
    if (!tag) return { error: 'El código HTML debe contener una etiqueta iframe o video.' };
    let match = tag[0].match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!match && tag[1].toLowerCase() === 'video') {
      const source = rawUrl.match(/<source\b[^>]*>/i);
      match = source?.[0].match(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i) ?? null;
    }
    target = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').replace(/&amp;/g, '&').trim();
    if (!target) return { error: 'El código embed no tiene un atributo src válido.' };
  }

  let url;
  try {
    url = new URL(target);
  } catch {
    return { error: 'El enlace no es una URL válida.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'Solo se admiten enlaces http:// o https://.' };
  }
  if (!hasHtml && rawUrl.length > 2048) return { error: 'El enlace es demasiado largo.' };

  const title = cleanText(body.title, 120);
  if (title.length < 2) return { error: 'El título es obligatorio (mínimo 2 caracteres).' };

  return {
    value: {
      url: rawUrl,
      kind,
      title,
      description: cleanText(body.description, 500),
      author: cleanText(body.author, 80),
      location: cleanText(body.location, 120),
      tags: cleanTags(body.tags != null ? body.tags : body.etiquetas),
    },
  };
}

function validateComment(body) {
  const ficha = cleanText(body.ficha || body.title, 120);
  if (ficha.length < 2) return { error: 'Falta la ficha del comentario.' };
  const text = cleanText(body.text, 1000);
  if (!text) return { error: 'El comentario no puede estar vacío.' };
  const author = cleanText(body.author, 60) || 'Anónimo';
  return { value: { ficha, author, text } };
}

function flattenFicha(slug, ficha) {
  const fields = ficha.fields;
  const title = cleanText(fields.nombre, 120) || slug;
  const base = {
    title,
    description: cleanText(fields.descripcion, 500),
    author: cleanText(fields.autor, 80),
    location: cleanText(fields.lugar, 120),
    tags: cleanTags(fields.etiquetas),
    comments: publicComments(slug, ficha.comentarios || []),
    createdAt:
      typeof fields.fecha === 'string' && fields.fecha ? fields.fecha : new Date().toISOString(),
  };
  return ficha.enlaces
    .map(validEnlace)
    .filter(Boolean)
    .map((enlace, index) => ({
      id: `${slug}--${index}`,
      url: enlace.url,
      kind: enlace.tipo,
      title,
      description: base.description,
      author: base.author,
      location: base.location,
      tags: base.tags,
      comments: base.comments,
      createdAt: base.createdAt,
    }));
}

async function fetchFile(path) {
  const config = githubConfig();
  const response = await github(
    `/repos/${config.repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}?ref=${encodeURIComponent(config.branch)}`,
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub ${response.status}`);
  const data = await response.json();
  return {
    sha: data.sha,
    text: Buffer.from(String(data.content || '').replace(/\n/g, ''), 'base64').toString('utf8'),
  };
}

async function putFile(path, text, sha, message) {
  const config = githubConfig();
  const response = await github(
    `/repos/${config.repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        content: Buffer.from(text, 'utf8').toString('base64'),
        branch: config.branch,
        ...(sha ? { sha } : {}),
      }),
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`GitHub ${response.status} ${detail.slice(0, 200)}`);
  }
  return response.json();
}

module.exports = async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (!githubConfig()) {
    response.statusCode = 503;
    response.end(JSON.stringify({ error: 'Falta configurar GITHUB_TOKEN en el proyecto.' }));
    return;
  }

  try {
    if (request.method === 'GET') {
      const config = githubConfig();
      const listing = await github(
        `/repos/${config.repo}/contents/${FICHAS_DIR}?ref=${encodeURIComponent(config.branch)}`,
      );
      if (listing.status === 404) {
        response.statusCode = 200;
        response.end(JSON.stringify({ items: [] }));
        return;
      }
      if (!listing.ok) throw new Error(`GitHub ${listing.status}`);
      const entries = await listing.json();
      const files = (Array.isArray(entries) ? entries : []).filter(
        (entry) =>
          entry.type === 'file' &&
          entry.name.endsWith('.md') &&
          !entry.name.startsWith('_') &&
          typeof entry.download_url === 'string',
      );

      const items = [];
      for (const file of files.slice(0, 200)) {
        const responseFile = await fetch(`${file.download_url}`);
        if (!responseFile.ok) continue;
        const md = await responseFile.text();
        const ficha = parseFichaFile(md);
        if (!ficha) continue;
        items.push(...flattenFicha(file.name.replace(/\.md$/i, ''), ficha));
      }

      response.statusCode = 200;
      response.end(JSON.stringify({ items }));
      return;
    }

    if (request.method === 'POST') {
      let body;
      try {
        body =
          typeof request.body === 'string'
            ? JSON.parse(request.body)
            : request.body && typeof request.body === 'object'
              ? request.body
              : await readJson(request);
      } catch {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: 'El cuerpo debe ser JSON válido.' }));
        return;
      }

      if (body && body.type === 'comment') {
        const commentCheck = validateComment(body);
        if (commentCheck.error) {
          response.statusCode = 400;
          response.end(JSON.stringify({ error: commentCheck.error }));
          return;
        }
        const commentValue = commentCheck.value;
        const commentSlug = slugify(commentValue.ficha);
        const commentPath = `${FICHAS_DIR}/${commentSlug}.md`;
        const target = await fetchFile(commentPath);
        if (!target) {
          response.statusCode = 404;
          response.end(JSON.stringify({ error: 'No existe la ficha en la que quieres comentar.' }));
          return;
        }
        const parsed = parseFichaFile(target.text);
        if (!parsed) {
          response.statusCode = 500;
          response.end(
            JSON.stringify({ error: 'La ficha existente no tiene frontmatter válido.' }),
          );
          return;
        }
        const rawComentarios = [
          ...(parsed.comentarios || []),
          { autor: commentValue.author, texto: commentValue.text, fecha: new Date().toISOString() },
        ];
        const updated = updateFichaComment(target.text, rawComentarios);
        if (!updated) throw new Error('No se pudo actualizar la ficha');
        const nombre = cleanText(parsed.fields.nombre, 120) || commentValue.ficha;
        await putFile(commentPath, updated, target.sha, `Comentar en ficha: ${nombre}`);
        const comments = publicComments(commentSlug, rawComentarios);
        response.statusCode = 201;
        response.end(JSON.stringify({ comment: comments[comments.length - 1], comments }));
        return;
      }

      const { error, value } = validate(body);
      if (error) {
        response.statusCode = 400;
        response.end(JSON.stringify({ error }));
        return;
      }

      const slug = slugify(value.title);
      const path = `${FICHAS_DIR}/${slug}.md`;
      const existing = await fetchFile(path);
      const newEnlace = {
        tipo: value.kind,
        url: value.url,
        titulo: cleanText(body.mediaTitle, 120) || value.title,
        poster: '',
        fuente: '',
      };

      let nombre = value.title;
      let fecha = new Date().toISOString();
      let tags = value.tags;
      let md;

      if (existing) {
        const parsed = parseFichaFile(existing.text);
        if (!parsed) {
          response.statusCode = 500;
          response.end(
            JSON.stringify({ error: 'La ficha existente no tiene frontmatter válido.' }),
          );
          return;
        }
        nombre = cleanText(parsed.fields.nombre, 120) || value.title;
        fecha =
          typeof parsed.fields.fecha === 'string' && parsed.fields.fecha
            ? parsed.fields.fecha
            : fecha;
        tags = cleanTags([...cleanTags(parsed.fields.etiquetas), ...value.tags]);
        const updated = updateFicha(existing.text, {
          nombre,
          descripcion: value.description,
          autor: value.author,
          lugar: value.location,
          etiquetas: tags,
          newEnlace,
        });
        if (!updated) throw new Error('No se pudo actualizar la ficha');
        md = updated;
      } else {
        md = renderFicha({
          nombre: value.title,
          descripcion: value.description,
          autor: value.author,
          lugar: value.location,
          etiquetas: tags,
          slug,
          fecha,
          enlaces: [newEnlace],
        });
      }

      const message = existing ? `Actualizar ficha: ${nombre}` : `Crear ficha: ${nombre}`;
      await putFile(path, md, existing?.sha, message);

      const item = {
        id: `${slug}--0`,
        url: value.url,
        kind: value.kind,
        title: nombre,
        description: value.description,
        author: value.author,
        location: value.location,
        tags,
        comments: existing ? publicComments(slug, parseFichaFile(md)?.comentarios || []) : [],
        createdAt: fecha,
      };

      response.statusCode = existing ? 200 : 201;
      response.end(JSON.stringify({ item }));
      return;
    }

    response.statusCode = 405;
    response.setHeader('Allow', 'GET, POST');
    response.end(JSON.stringify({ error: 'Método no permitido.' }));
  } catch (err) {
    response.statusCode = 502;
    response.end(
      JSON.stringify({
        error: 'No se pudo acceder al repositorio de fichas. Inténtalo de nuevo.',
        detail: err instanceof Error ? err.message.slice(0, 120) : undefined,
      }),
    );
  }
};

function readJson(request) {
  return new Promise((resolve, reject) => {
    let data = '';
    request.on('data', (chunk) => {
      data += chunk;
      if (data.length > 100_000) reject(new Error('too large'));
    });
    request.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}
