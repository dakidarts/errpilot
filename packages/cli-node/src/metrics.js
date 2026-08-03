/**
 * Provider performance metrics.
 */

import Conf from 'conf';

function createFallbackMetricsStore() {
  const data = new Map();
  return {
    get(key) {
      return data.get(key);
    },
    set(key, value) {
      data.set(key, value);
    },
  };
}

let metricsStore = null;

function getMetricsStore() {
  if (metricsStore) return metricsStore;
  let store;
  try {
    const storeDir = String(process.env.ERRPILOT_METRICS_DIR || '').trim();
    store = new Conf({
      projectName: 'errpilot-metrics',
      ...(storeDir ? { cwd: storeDir } : {}),
    });
  } catch {
    // Fall back to in-memory metrics when persistent storage is unavailable.
    store = createFallbackMetricsStore();
  }

  const fallbackStore = createFallbackMetricsStore();
  metricsStore = {
    get(key) {
      try {
        return store.get(key);
      } catch {
        return fallbackStore.get(key);
      }
    },
    set(key, value) {
      try {
        store.set(key, value);
      } catch {
        fallbackStore.set(key, value);
      }
    },
  };
  return metricsStore;
}

const MAX_SAMPLES = 20;

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round(value, digits = 2) {
  const base = 10 ** digits;
  return Math.round(toFiniteNumber(value, 0) * base) / base;
}

function percentile(samples = [], pct = 95) {
  const values = (Array.isArray(samples) ? samples : [])
    .map((item) => toFiniteNumber(item, NaN))
    .filter((item) => Number.isFinite(item))
    .sort((a, b) => a - b);
  if (!values.length) return 0;
  const target = Math.min(100, Math.max(0, toFiniteNumber(pct, 95)));
  const idx = Math.min(values.length - 1, Math.max(0, Math.ceil((target / 100) * values.length) - 1));
  return round(values[idx], 2);
}

function toIsoTs(ms) {
  const ts = toFiniteNumber(ms, 0);
  if (ts <= 0) return '';
  try {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  } catch {
    // ignore invalid dates
  }
  return '';
}

function updateEntry(entry, ok, latencyMs) {
  const latency = toFiniteNumber(latencyMs, 0);
  const next = entry && typeof entry === 'object' ? entry : {
    total: 0,
    success: 0,
    failure: 0,
    avgLatencyMs: 0,
    lastLatencyMs: 0,
    latencies: [],
    lastTs: 0,
    lastModel: '',
    models: {},
  };
  next.total += 1;
  if (ok) next.success += 1;
  else next.failure += 1;
  next.avgLatencyMs = ((next.avgLatencyMs * (next.total - 1)) + latency) / next.total;
  next.lastLatencyMs = latency;
  next.lastTs = Date.now();
  next.latencies = [...(next.latencies || []), latency].slice(-MAX_SAMPLES);
  return next;
}

function normalizeProviderEntry(rawEntry) {
  const entry = rawEntry && typeof rawEntry === 'object' ? rawEntry : {};
  const total = toFiniteNumber(entry.total, 0);
  const success = toFiniteNumber(entry.success, 0);
  const latencies = Array.isArray(entry.latencies) ? entry.latencies : [];
  return {
    ...entry,
    total,
    success,
    failure: toFiniteNumber(entry.failure, 0),
    avgLatencyMs: round(entry.avgLatencyMs || 0, 2),
    lastLatencyMs: round(entry.lastLatencyMs || 0, 2),
    successRate: total > 0 ? Math.round((success / total) * 100) : 0,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    lastSeen: toIsoTs(entry.lastTs || 0),
  };
}

function normalizeCommandEntry(rawEntry) {
  const entry = rawEntry && typeof rawEntry === 'object' ? rawEntry : {};
  const total = toFiniteNumber(entry.total, 0);
  const cached = toFiniteNumber(entry.cached, 0);
  const durations = Array.isArray(entry.durations) ? entry.durations : [];
  return {
    ...entry,
    total,
    cached,
    avgDurationMs: round(entry.avgDurationMs || 0, 2),
    lastDurationMs: round(entry.lastDurationMs || 0, 2),
    cacheHitRate: total > 0 ? Math.round((cached / total) * 100) : 0,
    durationP50Ms: percentile(durations, 50),
    durationP95Ms: percentile(durations, 95),
    lastSeen: toIsoTs(entry.lastTs || 0),
    providerCount: Object.keys(entry.provider && typeof entry.provider === 'object' ? entry.provider : {}).length,
    modelCount: Object.keys(entry.model && typeof entry.model === 'object' ? entry.model : {}).length,
  };
}

export function recordProviderMetric({ provider, model, ok, latencyMs }) {
  if (!provider) return;
  const rawData = getMetricsStore().get('providers');
  const data = rawData && typeof rawData === 'object' ? rawData : {};
  const entry = updateEntry(data[provider], ok, latencyMs);
  entry.lastModel = model || entry.lastModel;
  entry.models = entry.models || {};
  const modelKey = model || 'default';
  entry.models[modelKey] = updateEntry(entry.models[modelKey], ok, latencyMs);
  data[provider] = entry;
  getMetricsStore().set('providers', data);
}

export function recordCommandMetric({ command, provider, model, cached, durationMs }) {
  if (!command) return;
  const rawData = getMetricsStore().get('commands');
  const data = rawData && typeof rawData === 'object' ? rawData : {};
  const entry = data[command] && typeof data[command] === 'object' ? data[command] : {
    total: 0,
    cached: 0,
    avgDurationMs: 0,
    lastDurationMs: 0,
    lastTs: 0,
    provider: {},
    model: {},
    durations: [],
  };
  entry.total += 1;
  if (cached) entry.cached += 1;
  const duration = toFiniteNumber(durationMs, 0);
  entry.avgDurationMs = ((entry.avgDurationMs * (entry.total - 1)) + duration) / entry.total;
  entry.lastDurationMs = duration;
  entry.lastTs = Date.now();
  entry.durations = [...(entry.durations || []), duration].slice(-MAX_SAMPLES);
  if (provider) {
    entry.provider = entry.provider && typeof entry.provider === 'object' ? entry.provider : {};
    entry.provider[provider] = (entry.provider[provider] || 0) + 1;
  }
  if (model) {
    entry.model = entry.model && typeof entry.model === 'object' ? entry.model : {};
    entry.model[model] = (entry.model[model] || 0) + 1;
  }
  data[command] = entry;
  getMetricsStore().set('commands', data);
}

export function getObservabilityMetrics() {
  const providers = getProviderMetrics();
  const rawData = getMetricsStore().get('commands');
  const commandsRaw = rawData && typeof rawData === 'object' ? rawData : {};
  const commands = {};
  for (const [name, entry] of Object.entries(commandsRaw)) {
    commands[name] = normalizeCommandEntry(entry);
  }

  const providerRows = Object.entries(providers).map(([name, entry]) => ({ name, ...entry }));
  const commandRows = Object.entries(commands).map(([name, entry]) => ({ name, ...entry }));

  const providerCalls = providerRows.reduce((acc, item) => acc + toFiniteNumber(item.total, 0), 0);
  const providerSuccess = providerRows.reduce((acc, item) => acc + toFiniteNumber(item.success, 0), 0);
  const commandCalls = commandRows.reduce((acc, item) => acc + toFiniteNumber(item.total, 0), 0);
  const commandCached = commandRows.reduce((acc, item) => acc + toFiniteNumber(item.cached, 0), 0);
  const avgProviderLatencyMs = providerCalls
    ? round(providerRows.reduce((acc, item) => acc + (toFiniteNumber(item.avgLatencyMs, 0) * toFiniteNumber(item.total, 0)), 0) / providerCalls, 2)
    : 0;
  const avgCommandDurationMs = commandCalls
    ? round(commandRows.reduce((acc, item) => acc + (toFiniteNumber(item.avgDurationMs, 0) * toFiniteNumber(item.total, 0)), 0) / commandCalls, 2)
    : 0;

  const busiestProvider = providerRows.slice().sort((a, b) => toFiniteNumber(b.total, 0) - toFiniteNumber(a.total, 0))[0] || null;
  const busiestCommand = commandRows.slice().sort((a, b) => toFiniteNumber(b.total, 0) - toFiniteNumber(a.total, 0))[0] || null;
  const latestProviderTs = providerRows.reduce((acc, item) => Math.max(acc, toFiniteNumber(item.lastTs, 0)), 0);
  const latestCommandTs = commandRows.reduce((acc, item) => Math.max(acc, toFiniteNumber(item.lastTs, 0)), 0);

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      providers: providerRows.length,
      commands: commandRows.length,
      totalProviderCalls: providerCalls,
      totalCommandRuns: commandCalls,
      overallProviderSuccessRate: providerCalls ? Math.round((providerSuccess / providerCalls) * 100) : 0,
      overallCacheHitRate: commandCalls ? Math.round((commandCached / commandCalls) * 100) : 0,
      avgProviderLatencyMs,
      avgCommandDurationMs,
      busiestProvider: busiestProvider ? { name: busiestProvider.name, total: busiestProvider.total } : null,
      busiestCommand: busiestCommand ? { name: busiestCommand.name, total: busiestCommand.total } : null,
      lastProviderSeen: toIsoTs(latestProviderTs),
      lastCommandSeen: toIsoTs(latestCommandTs),
    },
    topProviders: providerRows
      .slice()
      .sort((a, b) => toFiniteNumber(b.total, 0) - toFiniteNumber(a.total, 0))
      .slice(0, 5)
      .map((item) => ({ name: item.name, total: item.total, successRate: item.successRate, latencyP95Ms: item.latencyP95Ms })),
    topCommands: commandRows
      .slice()
      .sort((a, b) => toFiniteNumber(b.total, 0) - toFiniteNumber(a.total, 0))
      .slice(0, 5)
      .map((item) => ({ name: item.name, total: item.total, cacheHitRate: item.cacheHitRate, durationP95Ms: item.durationP95Ms })),
    providers,
    commands,
  };
}

export function clearMetrics() {
  getMetricsStore().set('providers', {});
  getMetricsStore().set('commands', {});
}

export function getProviderMetrics() {
  const rawData = getMetricsStore().get('providers');
  const data = rawData && typeof rawData === 'object' ? rawData : {};
  const out = {};
  for (const [provider, entry] of Object.entries(data)) {
    const models = {};
    for (const [model, mEntry] of Object.entries((entry && entry.models) || {})) {
      models[model] = normalizeProviderEntry(mEntry);
    }
    out[provider] = { ...normalizeProviderEntry(entry), modelCount: Object.keys(models).length, models };
  }
  return out;
}

export function getProviderMetric(provider) {
  if (!provider) return null;
  const data = getProviderMetrics();
  return data[provider] || null;
}
