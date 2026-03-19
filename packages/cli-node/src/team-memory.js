import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function memoryPath(rootDir = process.cwd()) {
  return path.join(rootDir, '.errpilot', 'team-memory.json');
}

function load(rootDir = process.cwd()) {
  const file = memoryPath(rootDir);
  if (!existsSync(file)) return { entries: [] };
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(data.entries)) return { entries: [] };
    return data;
  } catch {
    return { entries: [] };
  }
}

function save(data, rootDir = process.cwd()) {
  const file = memoryPath(rootDir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function normalize(text = '') {
  return String(text).toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function similarity(a, b) {
  const as = new Set(normalize(a).split(' ').filter(Boolean));
  const bs = new Set(normalize(b).split(' ').filter(Boolean));
  if (!as.size || !bs.size) return 0;
  let common = 0;
  for (const token of as) {
    if (bs.has(token)) common += 1;
  }
  return common / Math.max(as.size, bs.size);
}

export function recordTeamMemory(entry, { rootDir = process.cwd() } = {}) {
  const data = load(rootDir);
  const next = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    ts: new Date().toISOString(),
    signature: String(entry.signature || ''),
    language: String(entry.language || 'unknown'),
    provider: String(entry.provider || 'unknown'),
    model: String(entry.model || 'unknown'),
    outcome: String(entry.outcome || 'accepted'),
    summary: String(entry.summary || ''),
    diffPreview: String(entry.diffPreview || '').slice(0, 3000),
    tags: Array.isArray(entry.tags) ? entry.tags.map((t) => String(t)) : [],
  };
  data.entries.push(next);
  if (data.entries.length > 1200) {
    data.entries = data.entries.slice(data.entries.length - 1200);
  }
  save(data, rootDir);
  return next;
}

export function searchSimilarFixes(query, { rootDir = process.cwd(), topK = 5 } = {}) {
  const data = load(rootDir);
  const ranked = data.entries
    .map((entry) => ({
      entry,
      score: Number(similarity(query, `${entry.signature}\n${entry.summary}\n${entry.diffPreview}`).toFixed(4)),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return ranked.map((item) => ({
    ...item.entry,
    score: item.score,
  }));
}

export function getTeamMemoryStats({ rootDir = process.cwd() } = {}) {
  const data = load(rootDir);
  const total = data.entries.length;
  const accepted = data.entries.filter((entry) => entry.outcome === 'accepted').length;
  const rejected = data.entries.filter((entry) => entry.outcome === 'rejected').length;
  return {
    total,
    accepted,
    rejected,
    acceptanceRate: total > 0 ? Number((accepted / total).toFixed(2)) : 0,
  };
}
