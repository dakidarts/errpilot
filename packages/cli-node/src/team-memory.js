import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { getConfig } from './config.js';
import { redactText } from './redact.js';

const MEMORY_DIR = '.errpilot';
const MEMORY_FILE = 'team-memory.json';
const DEFAULT_TOP_K = 5;
const DEFAULT_MAX_CHARS = 2400;
const DEFAULT_MAX_ENTRIES = 1200;

const BUILTIN_MEMORY_PATTERNS = [
  {
    id: 'builtin-dev-null-guard',
    ts: '2025-01-01T00:00:00.000Z',
    signature: 'TypeError: cannot read property of undefined',
    language: 'javascript',
    provider: 'errpilot',
    model: 'builtin-memory',
    outcome: 'accepted',
    summary: 'Add null/undefined guard before property access and return early when input is invalid.',
    diffPreview: 'if (value == null) return;\nreturn value.property;',
    tags: ['builtin', 'dev', 'null-guard'],
    environment: 'dev',
    modes: ['analyze', 'fix'],
  },
  {
    id: 'builtin-dev-import-fix',
    ts: '2025-01-01T00:00:00.000Z',
    signature: 'ModuleNotFoundError / Cannot find module',
    language: 'python',
    provider: 'errpilot',
    model: 'builtin-memory',
    outcome: 'accepted',
    summary: 'Pin dependency version, reinstall lockfile state, then rerun syntax/lint/test gates.',
    diffPreview: 'pip install -r requirements.txt\npython -m pytest',
    tags: ['builtin', 'dev', 'dependencies'],
    environment: 'dev',
    modes: ['analyze', 'fix'],
  },
  {
    id: 'builtin-prod-rollback',
    ts: '2025-01-01T00:00:00.000Z',
    signature: 'SEV1 production incident with elevated 5xx',
    language: 'unknown',
    provider: 'errpilot',
    model: 'builtin-memory',
    outcome: 'accepted',
    summary: 'Use staged rollback + feature flag containment before broad refactor during incident.',
    diffPreview: 'disable feature flag\nrollback deployment\nverify error budget burn rate',
    tags: ['builtin', 'prod', 'rollback'],
    environment: 'prod',
    modes: ['fix'],
  },
  {
    id: 'builtin-prod-hotfix-skip-tests',
    ts: '2025-01-01T00:00:00.000Z',
    signature: 'hotfix without targeted verification',
    language: 'unknown',
    provider: 'errpilot',
    model: 'builtin-memory',
    outcome: 'rejected',
    summary: 'Rejected pattern: broad hotfixes without narrow reproduction and rollback criteria.',
    diffPreview: 'large multi-file patch without verification steps',
    tags: ['builtin', 'prod', 'rejected'],
    environment: 'prod',
    modes: ['fix'],
  },
];

function normalizeEnvironment(environment) {
  if (environment === 'dev' || environment === 'prod' || environment === 'auto') return environment;
  return 'auto';
}

function normalizeOutcome(value) {
  const raw = String(value || 'accepted').toLowerCase();
  if (raw === 'accepted' || raw === 'rejected') return raw;
  return 'accepted';
}

function normalizeMode(mode) {
  return mode === 'fix' ? 'fix' : 'analyze';
}

export function memoryPath(rootDir = process.cwd()) {
  return path.join(rootDir, MEMORY_DIR, MEMORY_FILE);
}

function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text = '') {
  return new Set(normalize(text).split(' ').filter(Boolean));
}

function similarity(a, b) {
  const as = tokenize(a);
  const bs = tokenize(b);
  if (!as.size || !bs.size) return 0;
  let common = 0;
  for (const token of as) {
    if (bs.has(token)) common += 1;
  }
  return common / Math.max(as.size, bs.size);
}

function trimText(value, max = 3000) {
  return String(value || '').slice(0, Math.max(0, max));
}

function normalizeEntry(entry, { fallbackId = '', fallbackTs = '' } = {}) {
  const modeValue = entry?.mode;
  const modeList = Array.isArray(entry?.modes)
    ? entry.modes.map((item) => normalizeMode(item)).filter(Boolean)
    : (typeof modeValue === 'string' && modeValue.trim() ? [normalizeMode(modeValue)] : []);

  return {
    id: String(entry?.id || fallbackId || `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    ts: String(entry?.ts || fallbackTs || new Date().toISOString()),
    signature: String(entry?.signature || ''),
    language: String(entry?.language || 'unknown'),
    provider: String(entry?.provider || 'unknown'),
    model: String(entry?.model || 'unknown'),
    outcome: normalizeOutcome(entry?.outcome),
    summary: String(entry?.summary || ''),
    diffPreview: trimText(entry?.diffPreview || '', 3000),
    tags: Array.isArray(entry?.tags) ? entry.tags.map((item) => String(item)) : [],
    environment: normalizeEnvironment(entry?.environment || 'auto'),
    modes: modeList,
  };
}

function parseEntriesPayload(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
  if (payload && typeof payload === 'object' && Array.isArray(payload.entries)) return payload.entries.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
  return [];
}

function loadEntriesFromFile(filePath, { includeBuiltinMeta = false } = {}) {
  if (!existsSync(filePath)) return [];
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8'));
    const items = parseEntriesPayload(raw);
    return items.map((entry, index) => normalizeEntry(entry, {
      fallbackId: `${path.basename(filePath)}-${index + 1}`,
      fallbackTs: new Date(0).toISOString(),
    })).map((entry) => {
      if (!includeBuiltinMeta) return entry;
      return {
        ...entry,
        builtin: false,
      };
    });
  } catch {
    return [];
  }
}

function load(rootDir = process.cwd()) {
  const entries = loadEntriesFromFile(memoryPath(rootDir));
  return { entries };
}

function save(data, rootDir = process.cwd()) {
  const file = memoryPath(rootDir);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function inferFromRuntimeSignals(query = '') {
  const text = String(query || '').toLowerCase();
  const prodPattern = /(production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget)/;
  if (prodPattern.test(text)) {
    return { environment: 'prod', reason: 'runtime-signals' };
  }

  const envSignals = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ].filter(Boolean).map((item) => String(item).toLowerCase());

  if (envSignals.some((item) => item === 'prod' || item === 'production')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }

  return { environment: 'dev', reason: 'default-dev' };
}

export function inferMemoryEnvironment({ requestedEnvironment = 'auto', query = '' } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const inferred = inferFromRuntimeSignals(query);
  return {
    requested: 'auto',
    resolved: inferred.environment,
    reason: inferred.reason,
  };
}

function buildSourceDefinitions({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('memoryCustomPaths')) ? getConfig('memoryCustomPaths') : [];
  const argCustom = Array.isArray(customPaths) ? customPaths : [];

  return [
    { id: 'errpilot-builtin-memory', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/memory' },
    { id: 'workspace-memory', platform: 'workspace', kind: 'json', path: memoryPath(rootDir) },
    { id: 'codex-workspace-memory', platform: 'codex', kind: 'json', path: path.join(rootDir, '.codex', MEMORY_FILE) },
    { id: 'claude-workspace-memory', platform: 'claude', kind: 'json', path: path.join(rootDir, '.claude', MEMORY_FILE) },
    { id: 'vscode-workspace-memory', platform: 'vscode', kind: 'json', path: path.join(rootDir, '.vscode', MEMORY_FILE) },
    ...configuredCustom.map((item, index) => ({ id: `custom-memory-${index + 1}`, platform: 'custom', kind: 'jsonOrDir', path: String(item) })),
    ...argCustom.map((item, index) => ({ id: `arg-custom-memory-${index + 1}`, platform: 'custom', kind: 'jsonOrDir', path: String(item) })),
    { id: 'codex-global-memory', platform: 'codex', kind: 'json', path: path.join(home, '.codex', MEMORY_FILE) },
    { id: 'claude-global-memory', platform: 'claude', kind: 'json', path: path.join(home, '.claude', MEMORY_FILE) },
  ];
}

function resolveJsonOrDirSource(source, rootDir) {
  if (source.kind !== 'jsonOrDir') return source;
  let target = source.path;
  if (!path.isAbsolute(target)) {
    target = path.join(rootDir, target);
  }
  try {
    const stats = statSync(target);
    if (stats.isDirectory()) {
      return {
        ...source,
        kind: 'json',
        path: path.join(target, MEMORY_FILE),
      };
    }
  } catch {
    // Keep file candidate.
  }

  return {
    ...source,
    kind: 'json',
    path: target,
  };
}

function readSourceEntries(source) {
  if (source.kind === 'builtin') {
    return BUILTIN_MEMORY_PATTERNS.map((entry) => normalizeEntry(entry));
  }
  return loadEntriesFromFile(source.path);
}

function summarizeEntries(entries = []) {
  const total = entries.length;
  const accepted = entries.filter((entry) => entry.outcome === 'accepted').length;
  const rejected = entries.filter((entry) => entry.outcome === 'rejected').length;
  return {
    total,
    accepted,
    rejected,
    acceptanceRate: total > 0 ? Number((accepted / total).toFixed(2)) : 0,
  };
}

export function detectMemorySources({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const base = buildSourceDefinitions({ rootDir, customPaths });
  return base
    .map((source) => resolveJsonOrDirSource(source, rootDir))
    .map((source) => {
      const entries = readSourceEntries(source);
      const summary = summarizeEntries(entries);
      return {
        ...source,
        exists: source.kind === 'builtin' ? true : existsSync(source.path),
        entryCount: summary.total,
        accepted: summary.accepted,
        rejected: summary.rejected,
      };
    });
}

function scoreEntry(query, entry, { mode = 'fix', environment = 'dev' } = {}) {
  const haystack = `${entry.signature}\n${entry.summary}\n${entry.diffPreview}`;
  let score = similarity(query, haystack);
  if (score <= 0) return 0;

  if (entry.outcome === 'accepted') score *= 1.08;
  if (entry.outcome === 'rejected') score *= 0.92;

  if (entry.environment && entry.environment !== 'auto') {
    score *= entry.environment === environment ? 1.2 : 0.86;
  }

  const modes = Array.isArray(entry.modes) ? entry.modes : [];
  if (modes.length > 0) {
    score *= modes.includes(mode) ? 1.12 : 0.9;
  }

  return Number(score.toFixed(4));
}

function dedupeHits(hits) {
  const seen = new Set();
  const out = [];
  for (const item of hits) {
    const key = `${item.sourceId}:${normalize(item.signature)}:${normalize(item.summary)}:${item.outcome}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function gatherEntriesFromSources(sources) {
  const collected = [];
  for (const source of sources) {
    if (!source.exists && source.kind !== 'builtin') continue;
    const entries = readSourceEntries(source);
    for (const entry of entries) {
      collected.push({
        ...entry,
        sourceId: source.id,
        sourcePlatform: source.platform,
        sourcePath: source.path,
        sourceKind: source.kind,
      });
    }
  }
  return collected;
}

export function searchSimilarFixes(query, {
  rootDir = process.cwd(),
  topK,
  mode = 'fix',
  environment,
  customPaths = [],
} = {}) {
  const text = String(query || '').trim();
  if (!text) return [];

  const memoryTopKRaw = Number(topK ?? getConfig('memoryTopK') ?? DEFAULT_TOP_K);
  const memoryTopK = Number.isFinite(memoryTopKRaw) && memoryTopKRaw > 0 ? Math.max(1, Math.min(12, memoryTopKRaw)) : DEFAULT_TOP_K;
  const env = inferMemoryEnvironment({
    requestedEnvironment: environment || getConfig('memoryEnvironment'),
    query: text,
  });

  const sources = detectMemorySources({ rootDir, customPaths });
  const entries = gatherEntriesFromSources(sources);

  const ranked = entries
    .map((entry) => ({
      ...entry,
      score: scoreEntry(text, entry, {
        mode: normalizeMode(mode),
        environment: env.resolved,
      }),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || String(a.ts).localeCompare(String(b.ts)));

  return dedupeHits(ranked).slice(0, memoryTopK).map((item) => ({
    id: item.id,
    ts: item.ts,
    signature: item.signature,
    language: item.language,
    provider: item.provider,
    model: item.model,
    outcome: item.outcome,
    summary: item.summary,
    diffPreview: item.diffPreview,
    tags: item.tags,
    environment: item.environment,
    modes: item.modes,
    score: item.score,
    sourceId: item.sourceId,
    sourcePlatform: item.sourcePlatform,
    sourcePath: item.sourcePath,
    sourceKind: item.sourceKind,
  }));
}

function trimContext(text, maxChars) {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 32).trimEnd()}\n[memory-context-truncated]`;
}

function buildMemoryPromptContext({ mode, environment, hits, stats, activeSources }) {
  if (!hits.length) return '';
  const lines = [];
  lines.push(`ErrPilot memory runtime: mode=${mode}, environment=${environment}`);
  lines.push(`Memory acceptance=${Math.round((stats.acceptanceRate || 0) * 100)}% (${stats.accepted}/${stats.total || 0})`);
  if (activeSources.length > 0) {
    lines.push('Detected memory sources:');
    for (const source of activeSources.slice(0, 10)) {
      lines.push(`- ${source.platform} (${source.path}) => ${source.entryCount} entries`);
    }
  }
  lines.push('Use accepted patterns as hints, and avoid reusing rejected patterns without re-triage.');

  hits.forEach((hit, index) => {
    lines.push(`Match ${index + 1}: [${hit.outcome}] score=${hit.score} source=${hit.sourcePlatform}/${hit.sourceId}`);
    if (hit.signature) lines.push(`Signature: ${hit.signature}`);
    if (hit.summary) lines.push(`Summary: ${hit.summary}`);
    if (hit.diffPreview) lines.push(`Diff hint:\n${trimText(hit.diffPreview, 280)}`);
  });

  return lines.join('\n');
}

export function buildMemoryContext(query, {
  rootDir = process.cwd(),
  enabled,
  topK,
  maxChars,
  mode = 'fix',
  environment,
  customPaths = [],
} = {}) {
  const defaultEnabled = getConfig('memoryEnabled');
  const legacyEnabled = getConfig('teamMemoryEnabled');
  const isEnabled = typeof enabled === 'boolean'
    ? enabled
    : (typeof defaultEnabled === 'boolean' ? defaultEnabled : (legacyEnabled !== undefined ? legacyEnabled !== false : true));

  const requestedEnvironment = normalizeEnvironment(environment || getConfig('memoryEnvironment'));
  if (isEnabled === false) {
    return {
      enabled: false,
      text: '',
      matches: [],
      reason: 'disabled',
      mode: normalizeMode(mode),
      environment: null,
      requestedEnvironment,
      environmentReason: 'disabled',
      stats: { total: 0, accepted: 0, rejected: 0, acceptanceRate: 0 },
      sources: [],
    };
  }

  const env = inferMemoryEnvironment({ requestedEnvironment, query });
  const matches = searchSimilarFixes(query, {
    rootDir,
    topK,
    mode,
    environment: env.resolved,
    customPaths,
  });

  const sources = detectMemorySources({ rootDir, customPaths });
  const activeSources = sources.filter((source) => source.exists || source.kind === 'builtin');
  const allEntries = gatherEntriesFromSources(activeSources);
  const teamOnly = allEntries.filter((entry) => entry.sourceKind !== 'builtin');
  const stats = summarizeEntries(teamOnly);

  const memoryMaxCharsRaw = Number(maxChars ?? getConfig('memoryMaxChars') ?? DEFAULT_MAX_CHARS);
  const memoryMaxChars = Number.isFinite(memoryMaxCharsRaw) && memoryMaxCharsRaw > 300 ? memoryMaxCharsRaw : DEFAULT_MAX_CHARS;

  if (!matches.length) {
    return {
      enabled: true,
      text: '',
      matches: [],
      reason: 'no_hits',
      mode: normalizeMode(mode),
      environment: env.resolved,
      requestedEnvironment: env.requested,
      environmentReason: env.reason,
      stats,
      sources,
    };
  }

  const text = trimContext(buildMemoryPromptContext({
    mode: normalizeMode(mode),
    environment: env.resolved,
    hits: matches,
    stats,
    activeSources,
  }), memoryMaxChars);

  return {
    enabled: true,
    text,
    matches,
    reason: 'ok',
    mode: normalizeMode(mode),
    environment: env.resolved,
    requestedEnvironment: env.requested,
    environmentReason: env.reason,
    stats,
    sources,
  };
}

export function getTeamMemoryStats({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const sources = detectMemorySources({ rootDir, customPaths });
  const activeSources = sources.filter((source) => source.exists || source.kind === 'builtin');
  const entries = gatherEntriesFromSources(activeSources);
  const teamOnly = entries.filter((entry) => entry.sourceKind !== 'builtin');
  const summary = summarizeEntries(teamOnly);
  return {
    ...summary,
    sources,
  };
}

export function recordTeamMemory(entry, { rootDir = process.cwd() } = {}) {
  const data = load(rootDir);
  // Persist only redacted content — team memory files live in the workspace
  // and may be committed; LLM output and diffs can contain secrets.
  const next = normalizeEntry({
    ...entry,
    signature: redactText(String(entry?.signature || '')),
    summary: redactText(String(entry?.summary || '')),
    diffPreview: redactText(String(entry?.diffPreview || '')),
  }, {
    fallbackId: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    fallbackTs: new Date().toISOString(),
  });

  const configuredMax = Number(getConfig('memoryMaxEntries') ?? getConfig('teamMemoryMaxEntries') ?? DEFAULT_MAX_ENTRIES);
  const cap = Number.isFinite(configuredMax) && configuredMax > 0 ? Math.min(5000, configuredMax) : DEFAULT_MAX_ENTRIES;
  data.entries.push(next);
  if (data.entries.length > cap) {
    data.entries = data.entries.slice(data.entries.length - cap);
  }
  save(data, rootDir);
  return next;
}
