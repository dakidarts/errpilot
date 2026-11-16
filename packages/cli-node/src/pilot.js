import path from 'node:path';
import { chmodSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { extractErrorBlocks } from './batch.js';
import { extractLocation } from './ci.js';

const MAX_EVENTS_DEFAULT = 500;
const EMBEDDING_CACHE_DEFAULT_TTL_HOURS = 24;
const EMBEDDING_CACHE_DEFAULT_MAX = 400;
const SEMANTIC_MERGE_THRESHOLD_DEFAULT = 0.74;
const SEMANTIC_LEXICAL_THRESHOLD_DEFAULT = 0.62;
const SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT = 0.84;

function toFiniteNumber(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function semanticNormalize(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

function semanticTokens(text = '') {
  return semanticNormalize(text)
    .replace(/[^a-z0-9_#\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function semanticTrigrams(text = '') {
  const value = semanticNormalize(text).replace(/\s+/g, ' ');
  const grams = new Set();
  if (!value) return grams;
  if (value.length < 3) {
    grams.add(value);
    return grams;
  }
  for (let i = 0; i <= value.length - 3; i += 1) {
    grams.add(value.slice(i, i + 3));
  }
  return grams;
}

function jaccardSet(a, b) {
  if (!a.size && !b.size) return 1;
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = new Set([...a, ...b]).size;
  return union > 0 ? intersection / union : 0;
}

function lexicalSimilarity(a = '', b = '') {
  const tokenScore = jaccardSet(new Set(semanticTokens(a)), new Set(semanticTokens(b)));
  const trigramScore = jaccardSet(semanticTrigrams(a), semanticTrigrams(b));
  return Number((tokenScore * 0.65 + trigramScore * 0.35).toFixed(4));
}

function cosineSimilarity(vecA = [], vecB = []) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecB.length === 0) return null;
  if (vecA.length !== vecB.length) return null;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = Number(vecA[i]) || 0;
    const b = Number(vecB[i]) || 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!denom) return null;
  return Number((dot / denom).toFixed(4));
}

function stableHash(input = '') {
  const text = String(input || '');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildEmbeddingCacheKey(providerConfig = {}, text = '', embeddingModel = '') {
  const provider = providerConfig.provider || providerConfig.type || 'unknown';
  const model = embeddingModel || providerConfig.model || 'default';
  return `${provider}:${model}:${stableHash(semanticNormalize(text))}`;
}

function pruneEmbeddingCache(cache = {}, max = EMBEDDING_CACHE_DEFAULT_MAX) {
  const keys = Object.keys(cache);
  if (keys.length <= max) return cache;
  const entries = keys
    .map((key) => ({ key, ts: Number(cache[key]?.updatedAtTs || 0) }))
    .sort((a, b) => a.ts - b.ts);
  const next = { ...cache };
  while (entries.length > max) {
    const stale = entries.shift();
    if (!stale) break;
    delete next[stale.key];
  }
  return next;
}

async function fetchProviderEmbedding(text, { providerConfig = {}, embeddingModel } = {}) {
  const normalized = semanticNormalize(text);
  if (!normalized) return null;
  const model = embeddingModel || providerConfig.model;
  const type = providerConfig.type || providerConfig.provider;
  try {
    if (type === 'ollama') {
      const host = String(providerConfig.host || 'http://localhost:11434').replace(/\/+$/g, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        const res = await fetch(`${host}/api/embeddings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, prompt: normalized }),
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const data = await res.json();
        return Array.isArray(data?.embedding) ? data.embedding : null;
      } finally {
        clearTimeout(timer);
      }
    }

    const base = type === 'lmstudio'
      ? String(providerConfig.host || 'http://localhost:1234')
      : String(providerConfig.baseUrl || '');
    if (!base) return null;
    const endpoint = `${base.replace(/\/+$/g, '')}/embeddings`;
    const headers = { 'Content-Type': 'application/json' };
    if (providerConfig.apiKey) {
      headers.Authorization = `Bearer ${providerConfig.apiKey}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, input: normalized }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (Array.isArray(data?.data) && Array.isArray(data.data[0]?.embedding)) return data.data[0].embedding;
      if (Array.isArray(data?.embedding)) return data.embedding;
      return null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function getRuntimeStorePath(workspaceRoot = process.cwd()) {
  const root = path.resolve(workspaceRoot || process.cwd());
  return path.join(root, '.errpilot', 'runtime-store.json');
}

function normalizeEvents(events, maxEvents = MAX_EVENTS_DEFAULT) {
  return Array.isArray(events) ? events.slice(-Math.max(1, maxEvents)) : [];
}

function getWorkspaceData(workspaceRoot = process.cwd()) {
  const file = getRuntimeStorePath(workspaceRoot);
  let data = null;
  if (existsSync(file)) {
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      data = null;
    }
  }
  return {
    pilot: {
      running: false,
      pid: null,
      startedAt: null,
      updatedAt: null,
      sources: [],
      mode: 'manual',
      ...(data?.pilot || {}),
    },
    events: normalizeEvents(data?.events, MAX_EVENTS_DEFAULT),
    clusters: data?.clusters || {},
    embeddingCache: data?.embeddingCache || {},
  };
}

function setWorkspaceData(workspaceRoot, data) {
  const file = getRuntimeStorePath(workspaceRoot);
  const dir = path.dirname(file);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(dir, 0o700);
    chmodSync(file, 0o600);
  } catch {
    // Best effort on platforms without POSIX modes.
  }
}

export function getPilotState({ workspaceRoot = process.cwd() } = {}) {
  return getWorkspaceData(workspaceRoot).pilot;
}

export function setPilotState(patch, { workspaceRoot = process.cwd() } = {}) {
  const data = getWorkspaceData(workspaceRoot);
  data.pilot = {
    ...data.pilot,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  setWorkspaceData(workspaceRoot, data);
  return data.pilot;
}

export function classifyRuntimeSeverity(text = '') {
  const critical = /(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\d{4}-\d+|SQL injection|remote code execution)/i;
  const error = /(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)/i;
  if (critical.test(text)) return 'critical';
  if (error.test(text)) return 'error';
  return 'warning';
}

function normalizeFingerprintInput(text = '') {
  return text
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/[a-f0-9]{8,}/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildRuntimeFingerprint(text = '') {
  const normalized = normalizeFingerprintInput(text)
    .split('\n')
    .slice(0, 6)
    .join('\n');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildSemanticClusterKey(text = '') {
  const base = String(text || '').trim();
  if (!base) return 'sem_unknown';
  const normalized = base
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/\s+/g, ' ')
    .slice(0, 220);
  return `sem_${buildRuntimeFingerprint(normalized).slice(3)}`;
}

function allocateSemanticClusterId(data, semanticText = '') {
  const base = buildSemanticClusterKey(semanticText);
  if (!data.clusters[base]) return base;
  let suffix = 2;
  while (data.clusters[`${base}_${suffix}`]) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

function selectSemanticCluster(data, event, semanticOptions = {}) {
  const lexicalThreshold = toFiniteNumber(semanticOptions.lexicalMergeThreshold, SEMANTIC_LEXICAL_THRESHOLD_DEFAULT);
  const embeddingThreshold = toFiniteNumber(semanticOptions.embeddingMergeThreshold, SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT);
  const mergeThreshold = toFiniteNumber(semanticOptions.semanticMergeThreshold, SEMANTIC_MERGE_THRESHOLD_DEFAULT);
  const eventText = event.rootCause || event.message || event.block || '';
  const eventEmbedding = Array.isArray(event.semanticEmbedding) ? event.semanticEmbedding : null;
  const clusters = Object.values(data.clusters || {}).filter((item) => item?.groupingMode === 'semantic');
  let best = null;
  for (const cluster of clusters) {
    const clusterText = cluster.semanticText || cluster.rootCause || cluster.message || '';
    const lexicalScore = lexicalSimilarity(eventText, clusterText);
    const embeddingScore = (eventEmbedding && Array.isArray(cluster.embedding))
      ? cosineSimilarity(eventEmbedding, cluster.embedding)
      : null;
    const combinedScore = embeddingScore === null
      ? lexicalScore
      : Number((embeddingScore * 0.7 + lexicalScore * 0.3).toFixed(4));
    const passes = embeddingScore === null
      ? lexicalScore >= mergeThreshold
      : (combinedScore >= mergeThreshold && (embeddingScore >= embeddingThreshold || lexicalScore >= lexicalThreshold));
    if (!passes) continue;
    if (!best || combinedScore > best.combinedScore) {
      best = { cluster, lexicalScore, embeddingScore, combinedScore };
    }
  }
  return best;
}

export function inferRuntimeInsight(text = '') {
  const rules = [
    {
      pattern: /(undefined is not a function|cannot read (properties|property) of undefined|none type|attributeerror: 'nonetype')/i,
      rootCause: 'A nullable object is used without a guard or contract check.',
      suggestion: 'Add a null/type guard before the call path and validate upstream payload shape.',
    },
    {
      pattern: /(connection refused|timeout|timed out|econnreset|503|502|gateway timeout)/i,
      rootCause: 'A downstream service is unavailable or saturated.',
      suggestion: 'Add retry with bounded backoff, timeout budgets, and fallback behavior around this dependency.',
    },
    {
      pattern: /(permission denied|eacces|unauthorized|forbidden|401|403)/i,
      rootCause: 'Missing or invalid credentials/permissions for the requested operation.',
      suggestion: 'Verify token/secret scope and ensure runtime identity has required permissions.',
    },
    {
      pattern: /(out of memory|oom|heap out of memory|memoryerror)/i,
      rootCause: 'Memory pressure exceeded process or container limits.',
      suggestion: 'Profile hot allocations, bound in-memory buffers, and raise memory limits only after code-level controls.',
    },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(text)) {
      return { rootCause: rule.rootCause, suggestion: rule.suggestion };
    }
  }

  return {
    rootCause: 'Failure pattern is not yet classified by heuristic signatures.',
    suggestion: 'Capture a fuller trace and run `errpilot explain last-error --ai` for deeper triage.',
  };
}

function buildEvent(block, source = 'stdin') {
  const now = new Date().toISOString();
  const message = String(block || '').split('\n')[0]?.slice(0, 240) || 'Runtime error';
  const severity = classifyRuntimeSeverity(block);
  const fingerprint = buildRuntimeFingerprint(block);
  const location = extractLocation(block);
  const insight = inferRuntimeInsight(block);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: now,
    source,
    severity,
    message,
    block,
    fingerprint,
    location,
    rootCause: insight.rootCause,
    suggestion: insight.suggestion,
  };
}

export function analyzeRuntimeText(text, { source = 'stdin', maxBlocks = 25 } = {}) {
  const blocks = extractErrorBlocks(text || '', { maxBlocks });
  return blocks.map((block) => buildEvent(block, source));
}

export function ingestRuntimeText(text, { source = 'stdin', workspaceRoot = process.cwd(), maxBlocks = 25, maxEvents = MAX_EVENTS_DEFAULT } = {}) {
  const events = analyzeRuntimeText(text, { source, maxBlocks });
  return ingestRuntimeEvents(events, { workspaceRoot, maxEvents });
}

export function ingestRuntimeEvents(events, {
  workspaceRoot = process.cwd(),
  maxEvents = MAX_EVENTS_DEFAULT,
  groupingMode = 'signature',
  semantic = {},
} = {}) {
  if (!Array.isArray(events) || events.length === 0) {
    return { ingested: 0, events: [], clusters: getWorkspaceData(workspaceRoot).clusters };
  }

  const data = getWorkspaceData(workspaceRoot);
  data.events = normalizeEvents([...(data.events || []), ...events], maxEvents);
  data.clusters = data.clusters || {};
  data.embeddingCache = data.embeddingCache || {};

  for (const event of events) {
    const semanticText = event.rootCause || event.message || event.block || '';
    let clusterId = event.fingerprint;
    let semanticMatch = null;
    if (groupingMode === 'semantic') {
      semanticMatch = selectSemanticCluster(data, event, {
        lexicalMergeThreshold: event.lexicalMergeThreshold ?? semantic.lexicalMergeThreshold,
        embeddingMergeThreshold: event.embeddingMergeThreshold ?? semantic.embeddingMergeThreshold,
        semanticMergeThreshold: event.semanticMergeThreshold ?? semantic.semanticMergeThreshold,
      });
      clusterId = semanticMatch?.cluster?.clusterId || allocateSemanticClusterId(data, semanticText);
    }
    const cluster = data.clusters[clusterId] || {
      fingerprint: event.fingerprint,
      clusterId,
      groupingMode,
      count: 0,
      firstSeen: event.ts,
      lastSeen: event.ts,
      severity: event.severity,
      message: event.message,
      location: event.location,
      rootCause: event.rootCause,
      suggestion: event.suggestion,
      semanticText,
      embedding: Array.isArray(event.semanticEmbedding) ? event.semanticEmbedding : undefined,
      sources: {},
    };

    cluster.count += 1;
    cluster.lastSeen = event.ts;
    cluster.severity = event.severity;
    cluster.message = event.message;
    cluster.location = event.location;
    cluster.rootCause = event.rootCause;
    cluster.suggestion = event.suggestion;
    cluster.semanticText = semanticText || cluster.semanticText || cluster.message || '';
    if (Array.isArray(event.semanticEmbedding)) {
      if (Array.isArray(cluster.embedding) && cluster.embedding.length === event.semanticEmbedding.length) {
        // Running mean to keep cluster embedding representative.
        const prevCount = Math.max(1, cluster.count - 1);
        cluster.embedding = cluster.embedding.map((value, idx) => ((Number(value) || 0) * prevCount + (Number(event.semanticEmbedding[idx]) || 0)) / cluster.count);
      } else {
        cluster.embedding = [...event.semanticEmbedding];
      }
    }
    const srcKey = event.source || 'unknown';
    cluster.sources[srcKey] = (cluster.sources[srcKey] || 0) + 1;
    data.clusters[clusterId] = cluster;
  }

  data.pilot = {
    ...data.pilot,
    updatedAt: new Date().toISOString(),
  };

  setWorkspaceData(workspaceRoot, data);
  return { ingested: events.length, events, clusters: data.clusters };
}

export async function enrichRuntimeEventsEmbeddings(events, {
  workspaceRoot = process.cwd(),
  providerConfig = {},
  embeddingModel = '',
  cacheTtlHours = EMBEDDING_CACHE_DEFAULT_TTL_HOURS,
  cacheMax = EMBEDDING_CACHE_DEFAULT_MAX,
  providerEmbeddings = true,
  semanticMergeThreshold = SEMANTIC_MERGE_THRESHOLD_DEFAULT,
  lexicalMergeThreshold = SEMANTIC_LEXICAL_THRESHOLD_DEFAULT,
  embeddingMergeThreshold = SEMANTIC_EMBEDDING_THRESHOLD_DEFAULT,
} = {}) {
  if (!Array.isArray(events) || events.length === 0) return events || [];
  const data = getWorkspaceData(workspaceRoot);
  const now = Date.now();
  const ttlMs = Math.max(1, toFiniteNumber(cacheTtlHours, EMBEDDING_CACHE_DEFAULT_TTL_HOURS)) * 60 * 60 * 1000;
  data.embeddingCache = data.embeddingCache || {};

  const enriched = [];
  for (const event of events) {
    const semanticText = event.rootCause || event.message || event.block || '';
    const cacheKey = buildEmbeddingCacheKey(providerConfig, semanticText, embeddingModel);
    const cached = data.embeddingCache[cacheKey];
    const fresh = cached && Number(cached.updatedAtTs || 0) > 0 && (now - Number(cached.updatedAtTs || 0)) <= ttlMs;
    let vector = fresh && Array.isArray(cached.embedding) ? cached.embedding : null;

    if (!vector && providerEmbeddings) {
      vector = await fetchProviderEmbedding(semanticText, { providerConfig, embeddingModel });
      if (Array.isArray(vector) && vector.length > 0) {
        data.embeddingCache[cacheKey] = {
          provider: providerConfig.provider || 'unknown',
          model: embeddingModel || providerConfig.model || '',
          embedding: vector,
          updatedAt: new Date(now).toISOString(),
          updatedAtTs: now,
        };
      }
    }

    enriched.push({
      ...event,
      semanticEmbedding: Array.isArray(vector) ? vector : undefined,
      semanticMergeThreshold,
      lexicalMergeThreshold,
      embeddingMergeThreshold,
    });
  }

  data.embeddingCache = pruneEmbeddingCache(data.embeddingCache, Math.max(20, toFiniteNumber(cacheMax, EMBEDDING_CACHE_DEFAULT_MAX)));
  setWorkspaceData(workspaceRoot, data);
  return enriched;
}

export function getRuntimeEvents({ workspaceRoot = process.cwd(), limit = 20, severity } = {}) {
  const events = getWorkspaceData(workspaceRoot).events || [];
  const filtered = severity ? events.filter((event) => event.severity === severity) : events;
  return filtered.slice(-Math.max(1, limit)).reverse();
}

export function getLastRuntimeEvent({ workspaceRoot = process.cwd() } = {}) {
  const events = getWorkspaceData(workspaceRoot).events || [];
  return events.length ? events[events.length - 1] : null;
}

export function getRuntimeClusterStats({ workspaceRoot = process.cwd(), limit = 10 } = {}) {
  const clusters = Object.values(getWorkspaceData(workspaceRoot).clusters || {});
  const sorted = clusters.sort((a, b) => b.count - a.count || String(b.lastSeen).localeCompare(String(a.lastSeen)));
  return sorted.slice(0, Math.max(1, limit));
}

export function getKnownFingerprintSet({ workspaceRoot = process.cwd() } = {}) {
  return new Set(Object.keys(getWorkspaceData(workspaceRoot).clusters || {}));
}

export function clearRuntimeWorkspace({ workspaceRoot = process.cwd() } = {}) {
  setWorkspaceData(workspaceRoot, {
    pilot: {
      running: false,
      pid: null,
      startedAt: null,
      updatedAt: new Date().toISOString(),
      sources: [],
      mode: 'manual',
    },
    events: [],
    clusters: {},
    embeddingCache: {},
  });
}

export function readSourceInput(source) {
  if (!source || source === '-') return '';
  if (!existsSync(source)) return '';
  try {
    return readFileSync(source, 'utf8');
  } catch {
    return '';
  }
}

function pidRunsErrpilot(pid) {
  // Verify the PID actually belongs to an errpilot process before signaling.
  // PID recycling means a stale stored PID may now belong to an unrelated
  // process; never signal without checking the command line first.
  try {
    if (process.platform === 'win32') {
      const out = execSync(
        `wmic process where ProcessId=${pid} get CommandLine`,
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 },
      );
      return String(out || '').toLowerCase().includes('errpilot');
    }
    const out = execSync(`ps -p ${pid} -o command=`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 10000,
    });
    return String(out || '').toLowerCase().includes('errpilot');
  } catch {
    return false;
  }
}

export function stopPid(pid) {
  if (!pid) return false;
  const safePid = Number(pid);
  if (!Number.isFinite(safePid) || safePid <= 0) return false;
  if (!pidRunsErrpilot(safePid)) return false;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${safePid} /F`, { stdio: 'ignore' });
    } else {
      process.kill(safePid, 'SIGTERM');
    }
    return true;
  } catch {
    return false;
  }
}
