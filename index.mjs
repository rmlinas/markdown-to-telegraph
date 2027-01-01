const MAX_JSON_BYTES = 64 * 1024;
export const TELEGRAPH_API = 'https://api.telegra.ph/createPage';

const ALLOWED_IMAGE_RE = /^https?:\/\/[^\s]+\.(?:jpe?g|png|gif)$/i;
const INLINE_RE = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_RE = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const SEPARATOR_RE = /^\s*\|?\s*:?-{2,}:?(\s*\|\s*:?-{2,}:?)*\s*\|?\s*$/;

const isSeparator = (line) => SEPARATOR_RE.test(line) && line.includes('-');
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

function pushText(out, text) {
  if (!text) return;
  const t = text.replace(/[ \t]+/g, ' ');
  if (t) out.push(t);
}

function figureNode(alt, src) {
  return {
    tag: 'figure',
    children: [
      { tag: 'img', attrs: { src } },
      { tag: 'figcaption', children: [alt] },
    ],
  };
}

function parseInline(text) {
  const out = [];
  const re = new RegExp(INLINE_RE.source, 'g');
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    pushText(out, text.slice(last, m.index));
    if (m[1] !== undefined) {

      const alt = m[1];
      pushText(out, alt);
    } else if (m[3] !== undefined) {
      if (/^https?:\/\//i.test(m[4])) out.push({ tag: 'a', attrs: { href: m[4] }, children: [m[3]] });
      else pushText(out, m[3]);
    } else if (m[5] !== undefined) {
      out.push({ tag: 'strong', children: [m[5]] });
    } else if (m[6] !== undefined) {
      out.push({ tag: 'em', children: [m[6]] });
    }
    last = re.lastIndex;
  }
  pushText(out, text.slice(last));
  if (!out.length) out.push('');
  return out;
}

export function markdownToNodes(md) {
  let lines = String(md ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n');

  if (lines[0]?.trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') { lines = lines.slice(i + 1); break; }
    }
  }

  const out = [];
  let para = [];
  const flush = () => {
    if (!para.length) return;
    const joined = para.join(' ').trim().replace(/[ \t]+/g, ' ');
    if (joined) out.push({ tag: 'p', children: parseInline(joined) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { flush(); continue; }

    if (t.startsWith('|')) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(lines[i].trim()); i++; }
      i--;
      const dataRows = rows.filter((r) => !isSeparator(r));
      const header = dataRows.length ? cells(dataRows[0]) : [];
      if (!rows.some(isSeparator)) {
        for (const row of rows) out.push({ tag: 'p', children: [row] });
        continue;
      }
      for (const row of dataRows.slice(1)) {
        const text = cells(row)
          .map((value, k) => `${header[k] ?? `Column ${k + 1}`}: ${value}`)
          .join('; ');
        if (text) out.push({ tag: 'p', children: [text] });
      }
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      flush();
      out.push({ tag: heading[1].length <= 2 ? 'h3' : 'h4', children: parseInline(heading[2].trim()) });
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); out.push({ tag: 'hr' }); continue; }

    const list = line.match(LIST_RE);
    if (list) {
      flush();
      const ordered = /\d/.test(list[1]);
      const children = [];
      while (i < lines.length) {
        const item = lines[i].match(LIST_RE);
        if (!item || /\d/.test(item[1]) !== ordered) break;
        children.push({ tag: 'li', children: parseInline(item[2].trim()) });
        i++;
      }
      i--;
      out.push({ tag: ordered ? 'ol' : 'ul', children });
      continue;
    }

    const standaloneImage = t.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (standaloneImage) {
      flush();
      const src = standaloneImage[2].trim();
      if (ALLOWED_IMAGE_RE.test(src)) out.push(figureNode(standaloneImage[1], src));
      else out.push({ tag: 'p', children: [standaloneImage[1]] });
      continue;
    }

    para.push(t);
  }
  flush();

  const json = JSON.stringify(out);
  const bytes = Buffer.byteLength(json, 'utf8');
  if (bytes > MAX_JSON_BYTES) {
    throw new Error(`Encoded content exceeds 64 KiB (${bytes} bytes).`);
  }
  return out;
}

export function buildTelegraphPayload({ title, authorName, content, token } = {}) {
  if (typeof title !== 'string' || !title.trim() || title.length > 256) {
    throw new Error('Title must have 1–256 characters.');
  }
  const nodes = Array.isArray(content) ? content : markdownToNodes(content ?? '');
  const body = JSON.stringify(nodes);
  const bytes = Buffer.byteLength(body, 'utf8');
  if (bytes > MAX_JSON_BYTES) {
    throw new Error(`Encoded content exceeds 64 KiB (${bytes} bytes).`);
  }
  return {
    title,
    author_name: authorName ?? '',
    content: body,
    return_content: 'true',
    access_token: token ?? '',
  };
}

export async function createTelegraphPage({ payload, fetchImpl } = {}) {
  const fetchFn = fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new Error('Missing fetch implementation.');
  }

  let response;
  try {
    response = await fetchFn(TELEGRAPH_API, {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams(payload),
    });
  } catch {
    throw new Error('Telegraph request failed.');
  }

  if (!response || typeof response.ok !== 'boolean' || typeof response.json !== 'function') {
    throw new Error('Invalid response.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Invalid JSON.');
  }

  if (!response.ok || data?.ok !== true) {
    throw new Error(`Page creation failed (HTTP ${response.status}).`);
  }

  const result = data.result ?? {};
  const path = typeof result.path === 'string' ? result.path : '';
  const url = typeof result.url === 'string' ? result.url : (path ? `https://telegra.ph/${path}` : '');
  if (!url) throw new Error('Missing page URL.');
  return { url, path };
}

