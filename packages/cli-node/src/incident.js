import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'incident-history.json');
const MAX_HISTORY_ENTRIES = 1000;
const MAX_INCIDENT_BYTES = 10 * 1024 * 1024;

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_INCIDENT_HISTORY_FILE || '').trim();
  return override ? path.resolve(override) : DEFAULT_HISTORY_FILE;
}

function emptyHistory() {
  return { events: [] };
}

function readHistory() {
  try {
    const raw = readFileSync(resolveHistoryFile(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.events)) return emptyHistory();
    return parsed;
  } catch {
    return emptyHistory();
  }
}

function writeHistory(history) {
  try {
    const file = resolveHistoryFile();
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(history, null, 2), 'utf8');
  } catch {
    // best-effort only
  }
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractErrorText(payload) {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;

  if (payload.exception?.values?.length) {
    const first = payload.exception.values[0];
    const type = first?.type || 'Error';
    const value = first?.value || '';
    const frames = first?.stacktrace?.frames || [];
    const stack = frames
      .slice(-20)
      .map((frame) => `${frame.filename || 'unknown'}:${frame.lineno || '?'} in ${frame.function || 'unknown'}`)
      .join('\n');
    return `${type}: ${value}\n${stack}`.trim();
  }

  if (payload.error && typeof payload.error === 'object') {
    return JSON.stringify(payload.error, null, 2);
  }

  return JSON.stringify(payload, null, 2);
}

function inferIncidentId(payload = {}) {
  const candidate = payload?.id
    || payload?.event_id
    || payload?.eventId
    || payload?.issue?.id
    || payload?.incident?.id
    || payload?.fingerprint;
  return candidate ? String(candidate) : '';
}

function inferSeverity(text = '') {
  const value = String(text || '').toLowerCase();
  if (!value) return 'unknown';
  if (/(sev0|sev1|critical|fatal|panic|outage|customer impact|p0)/.test(value)) return 'critical';
  if (/(sev2|error|exception|failed|5xx|degraded|rollback)/.test(value)) return 'error';
  if (/(sev3|warn|warning|latency|timeout)/.test(value)) return 'warning';
  return 'info';
}

function inferSourceType(input = '', options = {}) {
  if (options.stdinText !== undefined || input === '-') return 'stdin';
  if (/^https?:\/\//i.test(input)) return 'url';
  try {
    if (existsSync(input)) return 'file';
  } catch {
    // permission errors or invalid paths fall through to 'raw'
  }
  return 'raw';
}

function normalizeStage(value) {
  const stage = String(value || 'ingest');
  return ['ingest', 'fix', 'timeline', 'share', 'preview'].includes(stage) ? stage : 'ingest';
}

function normalizeMode(value) {
  const mode = String(value || 'fix');
  return ['analyze', 'fix', 'maintenance'].includes(mode) ? mode : 'fix';
}

function normalizeSuccess(value) {
  if (value === true || value === false) return value;
  return true;
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeIncidentEvent(event = {}) {
  return {
    ts: event.ts ? new Date(event.ts).toISOString() : new Date().toISOString(),
    stage: normalizeStage(event.stage),
    command: String(event.command || 'incident'),
    mode: normalizeMode(event.mode),
    source: String(event.source || 'cli-node'),
    sourceType: String(event.sourceType || 'unknown'),
    provider: String(event.provider || 'unknown'),
    model: String(event.model || 'unknown'),
    severity: String(event.severity || 'unknown'),
    payloadFormat: String(event.payloadFormat || 'unknown'),
    rawChars: Math.max(0, Math.floor(toFiniteNumber(event.rawChars, 0))),
    errorChars: Math.max(0, Math.floor(toFiniteNumber(event.errorChars, 0))),
    errorLines: Math.max(0, Math.floor(toFiniteNumber(event.errorLines, 0))),
    incidentId: String(event.incidentId || ''),
    urlHost: String(event.urlHost || ''),
    hasPayload: Boolean(event.hasPayload),
    hasErrorText: Boolean(event.hasErrorText),
    diffDetected: Boolean(event.diffDetected),
    success: normalizeSuccess(event.success),
    confidenceScore: Number.isFinite(toFiniteNumber(event.confidenceScore, NaN))
      ? Number(toFiniteNumber(event.confidenceScore, 0).toFixed(2))
      : null,
    latencyMs: Math.max(0, Math.floor(toFiniteNumber(event.latencyMs, 0))),
    error: String(event.error || ''),
  };
}

export function recordIncidentEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeIncidentEvent(event);
  history.events.push(normalized);
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
  return normalized;
}

function matchEvent(event, filters = {}) {
  const keys = ['stage', 'sourceType', 'provider', 'model', 'command', 'mode', 'source'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(event[key] || '') !== expected) return false;
  }
  const success = String(filters.success || '').trim().toLowerCase();
  if (success === 'true' && event.success !== true) return false;
  if (success === 'false' && event.success !== false) return false;
  return true;
}

function summarizeEvents(events = []) {
  const total = events.length;
  const success = events.filter((item) => item.success === true).length;
  const failed = total - success;
  const avgRawChars = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.rawChars, 0), 0) / total).toFixed(2))
    : 0;
  const avgErrorChars = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.errorChars, 0), 0) / total).toFixed(2))
    : 0;
  const confidenceRows = events.filter((item) => Number.isFinite(toFiniteNumber(item.confidenceScore, NaN)));
  const avgConfidenceScore = confidenceRows.length
    ? Number((confidenceRows.reduce((acc, item) => acc + toFiniteNumber(item.confidenceScore, 0), 0) / confidenceRows.length).toFixed(2))
    : 0;
  const latest = events
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];
  return {
    total,
    success,
    failed,
    successRate: total ? Number((success / total).toFixed(3)) : 0,
    ingests: events.filter((item) => item.stage === 'ingest').length,
    fixes: events.filter((item) => item.stage === 'fix').length,
    timelines: events.filter((item) => item.stage === 'timeline').length,
    shares: events.filter((item) => item.stage === 'share').length,
    previews: events.filter((item) => item.stage === 'preview').length,
    avgRawChars,
    avgErrorChars,
    avgConfidenceScore,
    stages: new Set(events.map((item) => String(item.stage || 'ingest'))).size,
    sourceTypes: new Set(events.map((item) => String(item.sourceType || 'unknown'))).size,
    providers: new Set(events.map((item) => String(item.provider || 'unknown'))).size,
    models: new Set(events.map((item) => String(item.model || 'unknown'))).size,
    commands: new Set(events.map((item) => String(item.command || 'incident'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'provider') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || {
      total: 0,
      success: 0,
      failed: 0,
      avgRawChars: 0,
      avgErrorChars: 0,
      avgConfidenceScore: 0,
      confidenceSamples: 0,
    };
    bucket.total += 1;
    if (event.success === true) bucket.success += 1;
    else bucket.failed += 1;
    bucket.avgRawChars += toFiniteNumber(event.rawChars, 0);
    bucket.avgErrorChars += toFiniteNumber(event.errorChars, 0);
    if (Number.isFinite(toFiniteNumber(event.confidenceScore, NaN))) {
      bucket.avgConfidenceScore += toFiniteNumber(event.confidenceScore, 0);
      bucket.confidenceSamples += 1;
    }
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, item] of map.entries()) {
    out[name] = {
      total: item.total,
      success: item.success,
      failed: item.failed,
      successRate: item.total ? Number((item.success / item.total).toFixed(3)) : 0,
      avgRawChars: item.total ? Number((item.avgRawChars / item.total).toFixed(2)) : 0,
      avgErrorChars: item.total ? Number((item.avgErrorChars / item.total).toFixed(2)) : 0,
      avgConfidenceScore: item.confidenceSamples ? Number((item.avgConfidenceScore / item.confidenceSamples).toFixed(2)) : 0,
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

export function listIncidentEvents({
  limit = 50,
  stage = '',
  sourceType = '',
  provider = '',
  model = '',
  command = '',
  mode = '',
  source = '',
  success = '',
} = {}) {
  return (readHistory().events || [])
    .filter((event) => matchEvent(event, { stage, sourceType, provider, model, command, mode, source, success }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getIncidentObservability({
  top = 5,
  recent = 25,
  stage = '',
  sourceType = '',
  provider = '',
  model = '',
  command = '',
  mode = '',
  source = '',
  success = '',
} = {}) {
  const events = (readHistory().events || [])
    .filter((event) => matchEvent(event, { stage, sourceType, provider, model, command, mode, source, success }));
  const byStage = breakdown(events, 'stage');
  const bySourceType = breakdown(events, 'sourceType');
  const byProvider = breakdown(events, 'provider');
  const byModel = breakdown(events, 'model');
  const byCommand = breakdown(events, 'command');
  const bySource = breakdown(events, 'source');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      stage: stage || '',
      sourceType: sourceType || '',
      provider: provider || '',
      model: model || '',
      command: command || '',
      mode: mode || '',
      source: source || '',
      success: success || '',
    },
    summary: summarizeEvents(events),
    byStage,
    bySourceType,
    byProvider,
    byModel,
    byCommand,
    bySource,
    topStages: topFromBreakdown(byStage, top),
    topSourceTypes: topFromBreakdown(bySourceType, top),
    topProviders: topFromBreakdown(byProvider, top),
    topModels: topFromBreakdown(byModel, top),
    topCommands: topFromBreakdown(byCommand, top),
    topSources: topFromBreakdown(bySource, top),
    recent: listIncidentEvents({
      limit: recent,
      stage,
      sourceType,
      provider,
      model,
      command,
      mode,
      source,
      success,
    }),
  };
}

export function clearIncidentHistory() {
  writeHistory(emptyHistory());
}

export async function loadIncidentInput(input, options = {}) {
  if (!input) throw new Error('Incident input is required.');
  const startedAt = Date.now();
  const sourceType = inferSourceType(input, options);
  const timeoutSec = toFiniteNumber(options.timeoutSec, 20);
  const context = {
    command: options.command || 'incident',
    mode: options.mode || 'fix',
    source: options.source || 'cli-node',
  };

  try {
    let source = input;
    let text = '';
    let urlHost = '';

    if (sourceType === 'url') {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.max(1, timeoutSec) * 1000);
      try {
        const response = await fetch(input, {
          method: 'GET',
          headers: { 'User-Agent': 'errpilot-node-cli' },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Failed to fetch incident URL: HTTP ${response.status}`);
        // Cap remote payloads: a multi-GB "incident" URL must not OOM the CLI.
        const contentLength = Number(response.headers.get('content-length') || 0);
        if (Number.isFinite(contentLength) && contentLength > MAX_INCIDENT_BYTES) {
          throw new Error(`Incident payload exceeds ${MAX_INCIDENT_BYTES} bytes; refusing to ingest.`);
        }
        const raw = await response.text();
        if (Buffer.byteLength(raw, 'utf8') > MAX_INCIDENT_BYTES) {
          throw new Error(`Incident payload exceeds ${MAX_INCIDENT_BYTES} bytes; refusing to ingest.`);
        }
        text = raw;
      } finally {
        clearTimeout(timeout);
      }
      urlHost = (() => {
        try {
          return new URL(input).host || '';
        } catch {
          return '';
        }
      })();
    } else if (sourceType === 'stdin') {
      source = 'stdin';
      text = String(options.stdinText || '');
    } else if (sourceType === 'file') {
      try {
        text = readFileSync(input, 'utf8');
      } catch {
        text = readFileSync(input).toString('utf8');
      }
    } else {
      source = options.sourceLabel || 'raw-input';
      text = String(input);
    }

    const payload = safeJsonParse(text);
    const errorText = extractErrorText(payload || text);
    const incident = {
      source,
      raw: text,
      payload,
      errorText,
      incidentId: inferIncidentId(payload || {}),
      sourceType,
      payloadFormat: payload ? 'json' : 'text',
      severity: inferSeverity(errorText || text),
      urlHost,
    };

    if (options.record !== false) {
      recordIncidentEvent({
        stage: options.stage || 'ingest',
        ...context,
        sourceType,
        payloadFormat: incident.payloadFormat,
        severity: incident.severity,
        rawChars: text.length,
        errorChars: String(errorText || '').length,
        errorLines: String(errorText || '').split('\n').filter(Boolean).length,
        incidentId: incident.incidentId,
        urlHost: incident.urlHost,
        hasPayload: Boolean(payload),
        hasErrorText: Boolean(errorText),
        success: true,
        latencyMs: Date.now() - startedAt,
      });
    }
    return incident;
  } catch (error) {
    if (options.record !== false) {
      recordIncidentEvent({
        stage: options.stage || 'ingest',
        ...context,
        sourceType,
        success: false,
        error: error?.message || String(error),
        latencyMs: Date.now() - startedAt,
      });
    }
    throw error;
  }
}

export function buildFailingTestFirstPrompt(incident) {
  const text = incident?.errorText || incident?.raw || '';
  const snippet = text.slice(0, 6000);
  return [
    'Incident-to-fix mode enabled.',
    'Step 1: produce a reproducible failing test first.',
    'Step 2: propose minimal code patch that makes test pass.',
    'Step 3: include rollback and validation notes.',
    '',
    'Incident payload excerpt:',
    snippet,
  ].join('\n');
}
