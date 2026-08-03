/**
 * Response cache + observability.
 */

import Conf from 'conf';
import crypto from 'node:crypto';

const MAX_HISTORY_ENTRIES = 1500;
const HISTORY_KEY = 'history';
const INDEX_KEY = 'index';
const CACHE_STATS_PROJECT_NAME = 'errpilot-cache-stats';
const LEGACY_CACHE_STATS_PROJECT_NAME = 'errpilot-cache-observability';

let cacheStore = null;
let cacheObservabilityStore = null;

function shouldUseFallbackStore() {
  return String(process.env.ERRPILOT_CACHE_FORCE_FALLBACK || '') === '1';
}

function createFallbackStore() {
  const data = new Map();
  return {
    get(key) {
      return data.get(key);
    },
    set(key, value) {
      data.set(key, value);
    },
    delete(key) {
      data.delete(key);
    },
    clear() {
      data.clear();
    },
  };
}

function getCacheStore() {
  if (cacheStore) return cacheStore;
  if (shouldUseFallbackStore()) {
    cacheStore = createFallbackStore();
    return cacheStore;
  }
  try {
    cacheStore = new Conf({
      projectName: 'errpilot-cache',
    });
  } catch {
    cacheStore = createFallbackStore();
  }
  return cacheStore;
}

function getCacheObservabilityStore() {
  if (cacheObservabilityStore) return cacheObservabilityStore;
  if (shouldUseFallbackStore()) {
    cacheObservabilityStore = createFallbackStore();
    return cacheObservabilityStore;
  }
  try {
    const storeDir = String(process.env.ERRPILOT_CACHE_STATS_DIR || '').trim();
    cacheObservabilityStore = new Conf({
      projectName: CACHE_STATS_PROJECT_NAME,
      ...(storeDir ? { cwd: storeDir } : {}),
    });
    migrateLegacyCacheStatsStore(cacheObservabilityStore);
  } catch {
    cacheObservabilityStore = createFallbackStore();
  }
  return cacheObservabilityStore;
}

function hasStoreData(store) {
  const history = store.get(HISTORY_KEY);
  if (Array.isArray(history) && history.length > 0) return true;
  const index = store.get(INDEX_KEY);
  return Boolean(index && typeof index === 'object' && Object.keys(index).length > 0);
}

function migrateLegacyCacheStatsStore(store) {
  if (!store || hasStoreData(store)) return;
  try {
    const legacyStore = new Conf({ projectName: LEGACY_CACHE_STATS_PROJECT_NAME });
    if (!hasStoreData(legacyStore)) return;
    const legacyHistory = legacyStore.get(HISTORY_KEY);
    const legacyIndex = legacyStore.get(INDEX_KEY);
    if (Array.isArray(legacyHistory) && legacyHistory.length > 0) {
      store.set(HISTORY_KEY, legacyHistory);
    }
    if (legacyIndex && typeof legacyIndex === 'object' && Object.keys(legacyIndex).length > 0) {
      store.set(INDEX_KEY, legacyIndex);
    }
  } catch {
    // Best-effort migration only.
  }
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function readHistory() {
  const data = getCacheObservabilityStore().get(HISTORY_KEY);
  return Array.isArray(data) ? [...data] : [];
}

function writeHistory(events = []) {
  getCacheObservabilityStore().set(HISTORY_KEY, events);
}

function readIndex() {
  const data = getCacheObservabilityStore().get(INDEX_KEY);
  return data && typeof data === 'object' ? { ...data } : {};
}

function writeIndex(index = {}) {
  getCacheObservabilityStore().set(INDEX_KEY, index);
}

function normalizeContext(context = {}) {
  return {
    provider: String(context.provider || 'unknown'),
    model: String(context.model || 'unknown'),
    command: String(context.command || 'unknown'),
    mode: String(context.mode || 'analyze'),
    source: String(context.source || 'cli-node'),
  };
}

function estimatePayloadBytes(value) {
  try {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  } catch {
    return 0;
  }
}

function toIsoDate(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : '';
}

function normalizeEvent(event = {}) {
  const context = normalizeContext(event);
  const allowedOps = new Set(['get', 'set', 'clear']);
  const allowedResults = new Set(['hit', 'miss', 'expired', 'write', 'clear', 'error']);
  const op = allowedOps.has(String(event.op)) ? String(event.op) : 'get';
  const result = allowedResults.has(String(event.result)) ? String(event.result) : '';
  return {
    ts: toIsoDate(event.ts) || new Date().toISOString(),
    op,
    result,
    key: String(event.key || ''),
    provider: context.provider,
    model: context.model,
    command: context.command,
    mode: context.mode,
    source: context.source,
    ttlMs: Math.max(0, Math.floor(toFiniteNumber(event.ttlMs, 0))),
    expiresAt: toIsoDate(event.expiresAt),
    payloadBytes: Math.max(0, Math.floor(toFiniteNumber(event.payloadBytes, 0))),
    removedEntries: Math.max(0, Math.floor(toFiniteNumber(event.removedEntries, 0))),
    reason: String(event.reason || ''),
    error: String(event.error || ''),
  };
}

function recordCacheEvent(event = {}) {
  const history = readHistory();
  history.push(normalizeEvent(event));
  if (history.length > MAX_HISTORY_ENTRIES) {
    writeHistory(history.slice(history.length - MAX_HISTORY_ENTRIES));
    return;
  }
  writeHistory(history);
}

function matchObjectWithFilters(item = {}, filters = {}) {
  const keys = ['provider', 'model', 'command', 'mode', 'source'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(item[key] || '') !== expected) return false;
  }
  return true;
}

function matchEvent(event = {}, filters = {}) {
  if (!matchObjectWithFilters(event, filters)) return false;
  const op = String(filters.op || '').trim();
  const result = String(filters.result || '').trim();
  if (op && String(event.op || '') !== op) return false;
  if (result && String(event.result || '') !== result) return false;
  return true;
}

function pruneExpiredIndex() {
  const now = Date.now();
  const index = readIndex();
  let removed = 0;
  for (const [key, entry] of Object.entries(index)) {
    const expiresAt = toFiniteNumber(entry?.expiresAtMs, 0);
    if (expiresAt > 0 && now > expiresAt) {
      delete index[key];
      removed += 1;
    }
  }
  if (removed > 0) writeIndex(index);
  return removed;
}

function updateIndexOnSet(key, context, expiresAtMs, payloadBytes) {
  const now = new Date().toISOString();
  const index = readIndex();
  const current = index[key] || {};
  index[key] = {
    provider: String(context.provider || current.provider || 'unknown'),
    model: String(context.model || current.model || 'unknown'),
    command: String(context.command || current.command || 'unknown'),
    mode: String(context.mode || current.mode || 'analyze'),
    source: String(context.source || current.source || 'cli-node'),
    createdAt: String(current.createdAt || now),
    updatedAt: now,
    expiresAtMs: expiresAtMs > 0 ? expiresAtMs : 0,
    setCount: Math.max(1, Math.floor(toFiniteNumber(current.setCount, 0)) + 1),
    hitCount: Math.max(0, Math.floor(toFiniteNumber(current.hitCount, 0))),
    lastHitAt: String(current.lastHitAt || ''),
    payloadBytes: Math.max(0, Math.floor(toFiniteNumber(payloadBytes, current.payloadBytes || 0))),
  };
  writeIndex(index);
}

function updateIndexOnHit(key) {
  const index = readIndex();
  const current = index[key];
  if (!current) return;
  current.hitCount = Math.max(0, Math.floor(toFiniteNumber(current.hitCount, 0)) + 1);
  current.lastHitAt = new Date().toISOString();
  index[key] = current;
  writeIndex(index);
}

function removeFromIndex(key) {
  const index = readIndex();
  if (!Object.prototype.hasOwnProperty.call(index, key)) return;
  delete index[key];
  writeIndex(index);
}

function breakdown(events = [], key = 'provider') {
  const buckets = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = buckets.get(name) || {
      total: 0,
      gets: 0,
      sets: 0,
      clears: 0,
      hits: 0,
      misses: 0,
      expired: 0,
      payloadBytes: 0,
    };
    bucket.total += 1;
    if (event.op === 'get') bucket.gets += 1;
    if (event.op === 'set') bucket.sets += 1;
    if (event.op === 'clear') bucket.clears += 1;
    if (event.result === 'hit') bucket.hits += 1;
    if (event.result === 'miss') bucket.misses += 1;
    if (event.result === 'expired') bucket.expired += 1;
    bucket.payloadBytes += Math.max(0, toFiniteNumber(event.payloadBytes, 0));
    buckets.set(name, bucket);
  }
  const out = {};
  for (const [name, bucket] of buckets.entries()) {
    out[name] = {
      total: bucket.total,
      gets: bucket.gets,
      sets: bucket.sets,
      clears: bucket.clears,
      hits: bucket.hits,
      misses: bucket.misses,
      expired: bucket.expired,
      hitRate: bucket.gets ? Number((bucket.hits / bucket.gets).toFixed(3)) : 0,
      avgPayloadBytes: bucket.sets ? Math.round(bucket.payloadBytes / bucket.sets) : 0,
    };
  }
  return out;
}

function topFromBreakdown(data = {}, top = 5) {
  return Object.entries(data)
    .map(([name, value]) => ({ name, ...(value || {}) }))
    .sort((a, b) => (Number(b.total) - Number(a.total)) || String(a.name).localeCompare(String(b.name)))
    .slice(0, Math.max(1, Number(top) || 5));
}

function buildInventory(filters = {}) {
  pruneExpiredIndex();
  const rows = Object.entries(readIndex())
    .map(([key, value]) => ({ key, ...(value || {}) }))
    .filter((row) => matchObjectWithFilters(row, filters));
  const activeEntries = rows.length;
  const payloadBytes = rows.reduce((acc, row) => acc + Math.max(0, toFiniteNumber(row.payloadBytes, 0)), 0);
  return {
    activeEntries,
    payloadBytes,
    avgPayloadBytes: activeEntries ? Math.round(payloadBytes / activeEntries) : 0,
  };
}

/**
 * Build a stable cache key for a prompt.
 * @param {object} input
 * @param {string} input.provider
 * @param {string} input.model
 * @param {string} input.system
 * @param {string} input.user
 * @param {string} input.promptVersion
 * @returns {string}
 */
export function buildCacheKey({ provider, model, system, user, promptVersion }) {
  const hash = crypto.createHash('sha256');
  hash.update(String(provider));
  hash.update('\n');
  hash.update(String(model));
  hash.update('\n');
  hash.update(String(promptVersion));
  hash.update('\n');
  hash.update(String(system));
  hash.update('\n');
  hash.update(String(user));
  return hash.digest('hex');
}

/**
 * Get a cached value if present and not expired.
 * @param {string} key
 * @param {object} [context]
 * @returns {string|object|null}
 */
export function getCachedResponse(key, context = {}) {
  const meta = normalizeContext(context);
  const entry = getCacheStore().get(key);
  if (!entry) {
    recordCacheEvent({ op: 'get', result: 'miss', key, ...meta });
    return null;
  }

  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    getCacheStore().delete(key);
    removeFromIndex(key);
    recordCacheEvent({
      op: 'get',
      result: 'expired',
      key,
      ...meta,
      expiresAt: new Date(entry.expiresAt).toISOString(),
    });
    return null;
  }

  updateIndexOnHit(key);
  recordCacheEvent({
    op: 'get',
    result: 'hit',
    key,
    ...meta,
  });
  return entry.value ?? null;
}

/**
 * Store a cached response.
 * @param {string} key
 * @param {string|object} value
 * @param {number} ttlMs
 * @param {object} [context]
 */
export function setCachedResponse(key, value, ttlMs, context = {}) {
  const meta = normalizeContext(context);
  const safeTtlMs = Math.max(0, Math.floor(toFiniteNumber(ttlMs, 0)));
  const expiresAtMs = safeTtlMs > 0 ? Date.now() + safeTtlMs : 0;
  getCacheStore().set(key, { value, expiresAt: expiresAtMs || null });
  const payloadBytes = estimatePayloadBytes(value);
  updateIndexOnSet(key, meta, expiresAtMs, payloadBytes);
  recordCacheEvent({
    op: 'set',
    result: 'write',
    key,
    ...meta,
    ttlMs: safeTtlMs,
    expiresAt: expiresAtMs || null,
    payloadBytes,
  });
}

/**
 * Clear all cached entries.
 * @param {object} [context]
 * @returns {{removedEntries:number}}
 */
export function clearCache(context = {}) {
  const meta = normalizeContext(context);
  pruneExpiredIndex();
  const removedEntries = Object.keys(readIndex()).length;
  getCacheStore().clear();
  writeIndex({});
  recordCacheEvent({
    op: 'clear',
    result: 'clear',
    ...meta,
    removedEntries,
  });
  return { removedEntries };
}

/**
 * Clear only cache observability history.
 */
export function clearCacheHistory() {
  writeHistory([]);
}

/**
 * List cache events.
 * @param {object} [filters]
 * @returns {object[]}
 */
export function listCacheEvents({
  limit = 50,
  op = '',
  result = '',
  provider = '',
  model = '',
  command = '',
  mode = '',
  source = '',
} = {}) {
  return readHistory()
    .filter((event) => matchEvent(event, { op, result, provider, model, command, mode, source }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

/**
 * Build cache observability snapshot.
 * @param {object} [options]
 * @returns {object}
 */
export function getCacheObservability({
  top = 5,
  recent = 25,
  op = '',
  result = '',
  provider = '',
  model = '',
  command = '',
  mode = '',
  source = '',
} = {}) {
  pruneExpiredIndex();
  const allHistory = readHistory();
  const events = allHistory.filter((event) => matchEvent(event, { op, result, provider, model, command, mode, source }));
  const gets = events.filter((item) => item.op === 'get').length;
  const sets = events.filter((item) => item.op === 'set').length;
  const clears = events.filter((item) => item.op === 'clear').length;
  const hits = events.filter((item) => item.result === 'hit').length;
  const misses = events.filter((item) => item.result === 'miss').length;
  const expired = events.filter((item) => item.result === 'expired').length;
  const payloadBytes = events.reduce((acc, item) => acc + Math.max(0, toFiniteNumber(item.payloadBytes, 0)), 0);
  const latest = events.slice().sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];
  const inventory = buildInventory({ provider, model, command, mode, source });
  const byProvider = breakdown(events, 'provider');
  const byModel = breakdown(events, 'model');
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  const byOp = breakdown(events, 'op');
  const byResult = breakdown(events, 'result');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      op: op || '',
      result: result || '',
      provider: provider || '',
      model: model || '',
      command: command || '',
      mode: mode || '',
      source: source || '',
    },
    summary: {
      totalEvents: events.length,
      gets,
      sets,
      clears,
      hits,
      misses,
      expired,
      hitRate: gets ? Number((hits / gets).toFixed(3)) : 0,
      avgPayloadBytes: sets ? Math.round(payloadBytes / sets) : 0,
      providers: new Set(events.map((item) => String(item.provider || 'unknown'))).size,
      models: new Set(events.map((item) => String(item.model || 'unknown'))).size,
      commands: new Set(events.map((item) => String(item.command || 'unknown'))).size,
      modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
      sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
      lastSeen: latest?.ts || '',
      activeEntries: inventory.activeEntries,
      inventoryPayloadBytes: inventory.payloadBytes,
      inventoryAvgPayloadBytes: inventory.avgPayloadBytes,
    },
    byProvider,
    byModel,
    byCommand,
    byMode,
    bySource,
    byOp,
    byResult,
    topProviders: topFromBreakdown(byProvider, top),
    topCommands: topFromBreakdown(byCommand, top),
    topSources: topFromBreakdown(bySource, top),
    topOperations: topFromBreakdown(byOp, top),
    recent: events
      .slice()
      .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
      .slice(0, Math.max(1, Number(recent) || 25)),
  };
}
