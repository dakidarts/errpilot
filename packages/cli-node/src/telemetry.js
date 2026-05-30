/**
 * Opt-in telemetry with local observability snapshot support.
 */

import Conf from 'conf';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { getConfig } from './config.js';

const MAX_HISTORY_ENTRIES = 1000;
const DEFAULT_TIMEOUT_MS = 2000;
const DEFAULT_SAMPLE_RATE = 1;
const DEFAULT_MAX_PAYLOAD_BYTES = 24000;

let telemetryStore = null;

function createFallbackStore() {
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

function getTelemetryStore() {
  if (telemetryStore) return telemetryStore;
  const historyFileOverride = String(process.env.ERRPILOT_TELEMETRY_HISTORY_FILE || '').trim();
  if (historyFileOverride) {
    let data = {};
    try {
      data = JSON.parse(readFileSync(historyFileOverride, 'utf8'));
    } catch {
      data = {};
    }
    telemetryStore = {
      get(key) {
        return data[key];
      },
      set(key, value) {
        data[key] = value;
        try {
          mkdirSync(dirname(historyFileOverride), { recursive: true });
          writeFileSync(historyFileOverride, JSON.stringify(data, null, 2), 'utf8');
        } catch {
          // Best effort only.
        }
      },
    };
    return telemetryStore;
  }
  try {
    telemetryStore = new Conf({
      projectName: 'errpilot-telemetry',
    });
  } catch {
    telemetryStore = createFallbackStore();
  }
  return telemetryStore;
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const key = value.trim().toLowerCase();
    if (key === '1' || key === 'true' || key === 'yes' || key === 'on') return true;
    if (key === '0' || key === 'false' || key === 'no' || key === 'off') return false;
  }
  return fallback;
}

function clampSampleRate(value) {
  return Math.max(0, Math.min(1, toFiniteNumber(value, DEFAULT_SAMPLE_RATE)));
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function statusGroup(status = '') {
  const key = String(status || '').toLowerCase();
  if (key === 'sent') return 'sent';
  if (key === 'failed') return 'failed';
  if (key.startsWith('skipped_')) return 'skipped';
  if (key.startsWith('dropped_')) return 'dropped';
  return 'other';
}

function normalizeEventName(event) {
  const key = String(event || '').trim();
  return key || 'unknown';
}

function normalizeEndpoint(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw;
  }
}

function normalizeHistoryEvent(event = {}) {
  const status = String(event.status || 'unknown');
  let ts;
  try {
    ts = event.ts ? new Date(event.ts).toISOString() : new Date().toISOString();
  } catch {
    ts = new Date().toISOString();
  }
  return {
    ts,
    event: normalizeEventName(event.event),
    status,
    group: statusGroup(status),
    environment: String(event.environment || 'dev'),
    endpoint: normalizeEndpoint(event.endpoint || ''),
    provider: event.provider ? String(event.provider) : '',
    model: event.model ? String(event.model) : '',
    command: event.command ? String(event.command) : '',
    mode: event.mode ? String(event.mode) : '',
    cached: typeof event.cached === 'boolean' ? event.cached : null,
    durationMs: Number.isFinite(event.durationMs) ? Number(event.durationMs) : null,
    payloadBytes: Number.isFinite(event.payloadBytes) ? Number(event.payloadBytes) : null,
    httpStatus: Number.isFinite(event.httpStatus) ? Number(event.httpStatus) : null,
    error: event.error ? String(event.error) : '',
    source: event.source ? String(event.source) : '',
  };
}

function readHistory() {
  const data = getTelemetryStore().get('history');
  return Array.isArray(data) ? data : [];
}

function writeHistory(events = []) {
  getTelemetryStore().set('history', events);
}

function recordTelemetryEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeHistoryEvent(event);
  history.push(normalized);
  if (history.length > MAX_HISTORY_ENTRIES) {
    writeHistory(history.slice(history.length - MAX_HISTORY_ENTRIES));
    return normalized;
  }
  writeHistory(history);
  return normalized;
}

function resolveEnabled(overrideEnabled) {
  if (typeof overrideEnabled === 'boolean') return overrideEnabled;
  const envEnabled = process.env.ERRPILOT_TELEMETRY;
  if (typeof envEnabled === 'string' && envEnabled.trim()) {
    return normalizeBool(envEnabled, false);
  }
  return getConfig('telemetry') === true;
}

function resolveTelemetrySettings(overrides = {}) {
  const endpoint = String(
    overrides.endpoint
      || process.env.ERRPILOT_TELEMETRY_URL
      || process.env.ERRPILOT_TELEMETRY_ENDPOINT
      || getConfig('telemetryEndpoint')
      || ''
  ).trim();
  return {
    enabled: resolveEnabled(overrides.enabled),
    endpoint,
    requestedEnvironment: String(
      overrides.environment
      || process.env.ERRPILOT_TELEMETRY_ENV
      || getConfig('telemetryEnvironment')
      || 'auto'
    ).trim().toLowerCase(),
    timeoutMs: Math.max(
      250,
      Math.floor(
        toFiniteNumber(
          overrides.timeoutMs
            ?? process.env.ERRPILOT_TELEMETRY_TIMEOUT_MS
            ?? getConfig('telemetryTimeoutMs'),
          DEFAULT_TIMEOUT_MS
        )
      )
    ),
    sampleRate: clampSampleRate(
      overrides.sampleRate
        ?? process.env.ERRPILOT_TELEMETRY_SAMPLE_RATE
        ?? getConfig('telemetrySampleRate')
        ?? DEFAULT_SAMPLE_RATE
    ),
    maxPayloadBytes: Math.max(
      1024,
      Math.floor(
        toFiniteNumber(
          overrides.maxPayloadBytes
            ?? process.env.ERRPILOT_TELEMETRY_MAX_PAYLOAD_BYTES
            ?? getConfig('telemetryMaxPayloadBytes')
            ?? DEFAULT_MAX_PAYLOAD_BYTES,
          DEFAULT_MAX_PAYLOAD_BYTES
        )
      )
    ),
    source: String(overrides.source || 'errpilot-node'),
  };
}

export function inferTelemetryEnvironment({
  requestedEnvironment = 'auto',
  event = '',
  payload = {},
} = {}) {
  const normalized = String(requestedEnvironment || 'auto').trim().toLowerCase();
  if (normalized === 'dev' || normalized === 'prod') {
    return { environment: normalized, reason: 'requested' };
  }
  const eventName = String(event || '').toLowerCase();
  const mode = String(payload?.mode || payload?.command || '').toLowerCase();
  const ci = normalizeBool(process.env.CI || '', false) || payload?.ci === true;
  const provider = String(payload?.provider || '').toLowerCase();
  if (ci || eventName.includes('ci') || mode.includes('ci')) {
    return { environment: 'prod', reason: 'ci-runtime' };
  }
  if (mode === 'fix' || eventName === 'fix') {
    return { environment: 'prod', reason: 'fix-mode' };
  }
  if (provider === 'ollama' || provider === 'lmstudio') {
    return { environment: 'dev', reason: 'local-provider' };
  }
  return { environment: 'dev', reason: 'default-dev' };
}

function shouldSample(sampleRate) {
  if (sampleRate >= 1) return true;
  if (sampleRate <= 0) return false;
  return Math.random() <= sampleRate;
}

function safePayloadBytes(value) {
  try {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  } catch {
    return -1;
  }
}

function matchEvent(event, filters = {}) {
  const eventFilter = String(filters.event || '').trim();
  const statusFilter = String(filters.status || '').trim();
  const environmentFilter = String(filters.environment || '').trim();
  if (eventFilter && String(event.event || '') !== eventFilter) return false;
  if (statusFilter && String(event.status || '') !== statusFilter) return false;
  if (environmentFilter && String(event.environment || '') !== environmentFilter) return false;
  return true;
}

function summarizeEvents(events = []) {
  const total = events.length;
  const sent = events.filter((event) => event.group === 'sent').length;
  const failed = events.filter((event) => event.group === 'failed').length;
  const skipped = events.filter((event) => event.group === 'skipped').length;
  const dropped = events.filter((event) => event.group === 'dropped').length;
  const attempts = sent + failed;
  const avgDurationMs = attempts
    ? Number(
      (
        events
          .filter((event) => event.group === 'sent' || event.group === 'failed')
          .reduce((acc, event) => acc + toFiniteNumber(event.durationMs, 0), 0) / attempts
      ).toFixed(2)
    )
    : 0;
  return {
    total,
    sent,
    failed,
    skipped,
    dropped,
    attempts,
    successRate: attempts ? Number((sent / attempts).toFixed(2)) : 0,
    deliveryRate: total ? Number((sent / total).toFixed(2)) : 0,
    avgDurationMs,
  };
}

function buildBreakdown(events = [], key = 'event') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || [];
    bucket.push(event);
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, rows] of map.entries()) {
    const summary = summarizeEvents(rows);
    out[name] = {
      ...summary,
      lastSeen: rows
        .slice()
        .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0]?.ts || '',
    };
  }
  return out;
}

function topFromBreakdown(breakdown = {}, top = 5) {
  return Object.entries(breakdown)
    .map(([name, value]) => ({ name, ...(value || {}) }))
    .sort((a, b) => (Number(b.total) - Number(a.total)) || String(a.name).localeCompare(String(b.name)))
    .slice(0, Math.max(1, Number(top) || 5));
}

export function listTelemetryEvents({ limit = 50, event = '', status = '', environment = '' } = {}) {
  return readHistory()
    .filter((row) => matchEvent(row, { event, status, environment }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getTelemetryObservability({
  top = 5,
  recent = 25,
  event = '',
  status = '',
  environment = '',
} = {}) {
  const events = readHistory().filter((row) => matchEvent(row, { event, status, environment }));
  const summary = summarizeEvents(events);
  const byEvent = buildBreakdown(events, 'event');
  const byStatus = buildBreakdown(events, 'status');
  const byEnvironment = buildBreakdown(events, 'environment');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      event: event || '',
      status: status || '',
      environment: environment || '',
    },
    summary: {
      ...summary,
      events: Object.keys(byEvent).length,
      statuses: Object.keys(byStatus).length,
      environments: Object.keys(byEnvironment).length,
      lastSeen: events
        .slice()
        .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0]?.ts || '',
    },
    byEvent,
    byStatus,
    byEnvironment,
    topEvents: topFromBreakdown(byEvent, top),
    recent: listTelemetryEvents({ limit: recent, event, status, environment }),
  };
}

export function clearTelemetryHistory() {
  writeHistory([]);
}

export async function sendTelemetry(event, payload = {}, overrides = {}) {
  const name = normalizeEventName(event);
  const settings = resolveTelemetrySettings(overrides);
  const envMeta = inferTelemetryEnvironment({
    requestedEnvironment: settings.requestedEnvironment,
    event: name,
    payload,
  });
  const common = {
    ts: new Date().toISOString(),
    event: name,
    environment: envMeta.environment,
    endpoint: settings.endpoint,
    provider: payload?.provider ? String(payload.provider) : '',
    model: payload?.model ? String(payload.model) : '',
    command: payload?.command ? String(payload.command) : '',
    mode: payload?.mode ? String(payload.mode) : '',
    cached: typeof payload?.cached === 'boolean' ? payload.cached : null,
    source: settings.source,
  };

  if (!settings.enabled) {
    recordTelemetryEvent({ ...common, status: 'skipped_disabled' });
    return false;
  }

  if (!settings.endpoint) {
    recordTelemetryEvent({ ...common, status: 'skipped_missing_endpoint' });
    return false;
  }

  if (!shouldSample(settings.sampleRate)) {
    recordTelemetryEvent({ ...common, status: 'dropped_sampled' });
    return false;
  }

  const body = {
    event: name,
    timestamp: new Date().toISOString(),
    environment: envMeta.environment,
    environmentReason: envMeta.reason,
    payload,
  };
  const payloadBytes = safePayloadBytes(body);
  if (payloadBytes < 0 || payloadBytes > settings.maxPayloadBytes) {
    recordTelemetryEvent({
      ...common,
      status: 'dropped_oversize',
      payloadBytes: payloadBytes >= 0 ? payloadBytes : null,
    });
    return false;
  }

  const startedAt = Date.now();
  try {
    const response = await fetch(settings.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMs),
    });
    const ok = Boolean(response?.ok);
    recordTelemetryEvent({
      ...common,
      status: ok ? 'sent' : 'failed',
      durationMs: Date.now() - startedAt,
      payloadBytes,
      httpStatus: Number(response?.status) || null,
      error: ok ? '' : `HTTP ${Number(response?.status) || 0}`,
    });
    return ok;
  } catch (error) {
    recordTelemetryEvent({
      ...common,
      status: 'failed',
      durationMs: Date.now() - startedAt,
      payloadBytes,
      error: error?.message ? String(error.message) : 'request failed',
    });
    return false;
  }
}
