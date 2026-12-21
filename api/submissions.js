const KEY = 'contraluz:items';
const MAX_ITEMS = 1000;

function kvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

async function pipeline(commands) {
  const config = kvConfig();
  if (!config) return null;
  const response = await fetch(`${config.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!response.ok) throw new Error(`KV ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('KV response');
  return data;
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function validate(body) {
  if (!body || typeof body !== 'object') return { error: 'Cuerpo inválido.' };

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const kind = ['photo', 'video', 'embed'].includes(body.kind) ? body.kind : null;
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

  const description = cleanText(body.description, 500);
  const author = cleanText(body.author, 80);
  const location = cleanText(body.location, 120);

  return { value: { url: rawUrl, kind, title, description, author, location } };
}

module.exports = async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (!kvConfig()) {
    response.statusCode = 503;
    response.end(JSON.stringify({ error: 'El almacén de envíos no está configurado.' }));
    return;
  }

  try {
    if (request.method === 'GET') {
      const result = await pipeline([['LRANGE', KEY, 0, MAX_ITEMS - 1]]);
      const rawItems = Array.isArray(result?.[0]?.result) ? result[0].result : [];
      const items = [];
      for (const raw of rawItems) {
        try {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
            items.push(parsed);
          }
        } catch {
          // Ignore corrupted entries.
        }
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

      const { error, value } = validate(body);
      if (error) {
        response.statusCode = 400;
        response.end(JSON.stringify({ error }));
        return;
      }

      const item = {
        id: crypto.randomUUID(),
        ...value,
        createdAt: new Date().toISOString(),
      };

      await pipeline([
        ['LPUSH', KEY, JSON.stringify(item)],
        ['LTRIM', KEY, 0, MAX_ITEMS - 1],
      ]);

      response.statusCode = 201;
      response.end(JSON.stringify({ item }));
      return;
    }

    response.statusCode = 405;
    response.setHeader('Allow', 'GET, POST');
    response.end(JSON.stringify({ error: 'Método no permitido.' }));
  } catch {
    response.statusCode = 502;
    response.end(JSON.stringify({ error: 'No se pudo acceder al almacén de envíos.' }));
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
