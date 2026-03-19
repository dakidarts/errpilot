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
  try {
    metricsStore = new Conf({
      projectName: 'errpilot-metrics',
    });
  } catch {
    // Fall back to in-memory metrics when persistent storage is unavailable.
    metricsStore = createFallbackMetricsStore();
  }
  return metricsStore;
}

const MAX_SAMPLES = 20;

function updateEntry(entry, ok, latencyMs) {
  const next = entry || {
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
  next.avgLatencyMs = ((next.avgLatencyMs * (next.total - 1)) + latencyMs) / next.total;
  next.lastLatencyMs = latencyMs;
  next.lastTs = Date.now();
  next.latencies = [...(next.latencies || []), latencyMs].slice(-MAX_SAMPLES);
  return next;
}

export function recordProviderMetric({ provider, model, ok, latencyMs }) {
  if (!provider) return;
  const data = getMetricsStore().get('providers') || {};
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
  const data = getMetricsStore().get('commands') || {};
  const entry = data[command] || {
    total: 0,
    cached: 0,
    avgDurationMs: 0,
    lastDurationMs: 0,
    lastTs: 0,
    provider: {},
    model: {},
  };
  entry.total += 1;
  if (cached) entry.cached += 1;
  const duration = Number.isFinite(durationMs) ? durationMs : 0;
  entry.avgDurationMs = ((entry.avgDurationMs * (entry.total - 1)) + duration) / entry.total;
  entry.lastDurationMs = duration;
  entry.lastTs = Date.now();
  if (provider) {
    entry.provider[provider] = (entry.provider[provider] || 0) + 1;
  }
  if (model) {
    entry.model[model] = (entry.model[model] || 0) + 1;
  }
  data[command] = entry;
  getMetricsStore().set('commands', data);
}

export function getObservabilityMetrics() {
  const providers = getProviderMetrics();
  const commands = getMetricsStore().get('commands') || {};
  const normalizedCommands = {};
  for (const [name, entry] of Object.entries(commands)) {
    const total = entry.total || 0;
    const cached = entry.cached || 0;
    normalizedCommands[name] = {
      ...entry,
      cacheHitRate: total > 0 ? Math.round((cached / total) * 100) : 0,
    };
  }
  return { providers, commands: normalizedCommands };
}

export function clearMetrics() {
  getMetricsStore().set('providers', {});
  getMetricsStore().set('commands', {});
}

export function getProviderMetrics() {
  const data = getMetricsStore().get('providers') || {};
  const normalize = (entry) => {
    if (!entry) return null;
    const successRate = entry.total ? Math.round((entry.success / entry.total) * 100) : 0;
    return { ...entry, successRate };
  };
  const out = {};
  for (const [provider, entry] of Object.entries(data)) {
    const models = {};
    for (const [model, mEntry] of Object.entries(entry.models || {})) {
      models[model] = normalize(mEntry);
    }
    out[provider] = { ...normalize(entry), models };
  }
  return out;
}

export function getProviderMetric(provider) {
  if (!provider) return null;
  const data = getProviderMetrics();
  return data[provider] || null;
}
