import fs from 'node:fs';
import path from 'node:path';

export function getPromptsDir() {
  if (process.env.ERRPILOT_PROMPTS_DIR) {
    return process.env.ERRPILOT_PROMPTS_DIR;
  }
  return path.join(process.cwd(), 'prompts');
}

let promptCache = null;
const PROMPT_CACHE_VERSION = 1;

function getPromptCachePath(dir) {
  return path.join(dir, '.errpilot-prompt-index.json');
}

export function getPromptCacheInfo() {
  const dir = getPromptsDir();
  const cachePath = getPromptCachePath(dir);
  if (!fs.existsSync(cachePath)) {
    return { dir, path: cachePath, exists: false, items: 0, generatedAt: null };
  }
  try {
    const raw = fs.readFileSync(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      dir,
      path: cachePath,
      exists: true,
      items: Array.isArray(parsed?.items) ? parsed.items.length : 0,
      generatedAt: typeof parsed?.generatedAt === 'number' ? parsed.generatedAt : null,
    };
  } catch {
    return { dir, path: cachePath, exists: true, items: 0, generatedAt: null };
  }
}

export function clearPromptCacheFile() {
  const dir = getPromptsDir();
  const cachePath = getPromptCachePath(dir);
  promptCache = null;
  if (fs.existsSync(cachePath)) {
    try {
      fs.unlinkSync(cachePath);
    } catch {
      // ignore
    }
  }
  return { path: cachePath };
}

export function rebuildPromptCache() {
  promptCache = null;
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.md'))
    .map((file) => {
      const full = path.join(dir, file);
      const stat = fs.statSync(full);
      return {
        file,
        name: path.basename(file, '.md').toLowerCase(),
        full,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    })
    .filter(f => f.name);
  const index = [];
  for (const file of files) {
    const name = file.name;
    try {
      const content = fs.readFileSync(file.full, 'utf8');
      const parsed = parseFrontmatter(content);
      index.push({ name, content, meta: parsed.meta, summary: summarizeBody(parsed.body) });
    } catch {
      // ignore
    }
  }
  promptCache = index;
  writePromptCache(
    dir,
    files.map(f => ({ name: f.name, mtimeMs: f.mtimeMs, size: f.size })),
    index
  );
  return index;
}

function readPromptCache(dir, files) {
  const cachePath = getPromptCachePath(dir);
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = fs.readFileSync(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== PROMPT_CACHE_VERSION) return null;
    if (!Array.isArray(parsed.files) || !Array.isArray(parsed.items)) return null;
    const fileMap = new Map(files.map(f => [f.name, f]));
    if (parsed.files.length !== files.length) return null;
    for (const file of parsed.files) {
      const current = fileMap.get(file.name);
      if (!current) return null;
      if (Number(file.mtimeMs) !== Number(current.mtimeMs)) return null;
      if (Number(file.size) !== Number(current.size)) return null;
    }
    return parsed.items;
  } catch {
    return null;
  }
}

function writePromptCache(dir, files, items) {
  const cachePath = getPromptCachePath(dir);
  const payload = {
    version: PROMPT_CACHE_VERSION,
    generatedAt: Date.now(),
    files,
    items,
  };
  try {
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function parseFrontmatter(content = '') {
  const trimmed = String(content).trimStart();
  if (!trimmed.startsWith('---')) {
    return { meta: {}, body: content };
  }
  const endIndex = trimmed.indexOf('\n---', 3);
  if (endIndex === -1) {
    return { meta: {}, body: content };
  }
  const rawFrontmatter = trimmed.slice(3, endIndex).trim();
  const body = trimmed.slice(endIndex + 4).trimStart();
  const meta = {};
  let currentKey = '';
  for (const line of rawFrontmatter.split('\n')) {
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (keyMatch) {
      const key = keyMatch[1].toLowerCase();
      const value = keyMatch[2].trim();
      currentKey = key;
      if (key === 'tags') {
        if (value.startsWith('[') && value.endsWith(']')) {
          const inner = value.slice(1, -1);
          meta.tags = inner.split(',').map(t => t.trim()).filter(Boolean);
        } else if (value) {
          meta.tags = value.split(',').map(t => t.trim()).filter(Boolean);
        } else {
          meta.tags = [];
        }
      } else if (value) {
        meta[key] = value;
      }
      continue;
    }
    const listMatch = line.match(/^-\s*(.+)$/);
    if (listMatch && currentKey === 'tags') {
      const tags = Array.isArray(meta.tags) ? meta.tags : [];
      tags.push(listMatch[1].trim());
      meta.tags = tags;
    }
  }
  return { meta, body };
}

function summarizeBody(body = '') {
  const first = String(body).split('\n').map(l => l.trim()).filter(Boolean)[0] || '';
  return first.slice(0, 140);
}

function loadPromptIndex() {
  if (promptCache) return promptCache;
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.md'))
    .map((file) => {
      const full = path.join(dir, file);
      const stat = fs.statSync(full);
      return {
        file,
        name: path.basename(file, '.md').toLowerCase(),
        full,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      };
    })
    .filter(f => f.name);
  const cached = readPromptCache(dir, files.map(f => ({ name: f.name, mtimeMs: f.mtimeMs, size: f.size })));
  if (cached) {
    promptCache = cached;
    return cached;
  }
  const index = [];
  for (const file of files) {
    const name = file.name;
    try {
      const content = fs.readFileSync(file.full, 'utf8');
      const parsed = parseFrontmatter(content);
      index.push({ name, content, meta: parsed.meta, summary: summarizeBody(parsed.body) });
    } catch {
      // ignore
    }
  }
  promptCache = index;
  writePromptCache(
    dir,
    files.map(f => ({ name: f.name, mtimeMs: f.mtimeMs, size: f.size })),
    index
  );
  return index;
}

export function listPromptTemplates() {
  return loadPromptIndex().map(entry => entry.name);
}

export function listPromptTemplateMeta() {
  return loadPromptIndex().map(entry => ({
    name: entry.name,
    title: entry.meta?.title,
    tags: entry.meta?.tags || [],
    summary: entry.summary || '',
  }));
}

export function getPromptTemplate(name) {
  if (!name) return null;
  const found = loadPromptIndex().find(entry => entry.name === String(name).toLowerCase());
  return found ? { name: found.name, content: found.content, meta: found.meta || {}, summary: found.summary || '' } : null;
}

export function loadPromptTemplates(errorText = '', extraContext = '', options = {}) {
  const index = loadPromptIndex();
  if (!index.length) return null;
  const haystack = `${errorText}\n${extraContext}`.toLowerCase();
  const matches = [];

  const force = options.prompt || options.promptName || null;
  if (force) {
    const forced = index.find(e => e.name === String(force).toLowerCase());
    if (forced) matches.push(forced.content);
  }

  for (const entry of index) {
    if (force && entry.name === String(force).toLowerCase()) continue;
    if (haystack.includes(entry.name)) {
      matches.push(entry.content);
    }
  }
  return matches.length ? matches.join('\n\n') : null;
}
