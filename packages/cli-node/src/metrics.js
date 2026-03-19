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
