import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'confidence-history.json');
const MAX_ENTRIES = 800;

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_CONFIDENCE_HISTORY_FILE || '').trim();
  return override ? path.resolve(override) : DEFAULT_HISTORY_FILE;
}

function emptyHistory() {
  return { events: [] };
}

function safeRate(success = 0, total = 0) {
  return total > 0 ? Number((success / total).toFixed(2)) : 0;
}

function readHistory() {
  try {
    const raw = readFileSync(resolveHistoryFile(), 'utf8');
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.events)) return emptyHistory();
    return data;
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
    // ignore disk write issues
  }
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function normalizeEvent(event = {}) {
  let ts;
  if (event.ts) {
    try {
      const d = new Date(event.ts);
      ts = Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
    } catch {
      ts = new Date().toISOString();
    }
  } else {
    ts = new Date().toISOString();
  }
  return {
    ts,
    language: String(event.language || 'unknown'),
    provider: String(event.provider || 'unknown'),
    model: String(event.model || 'unknown'),
    command: String(event.command || 'fix'),
    success: Boolean(event.success),
    score: Number.isFinite(event.score) ? Number(event.score) : null,
    level: event.level ? String(event.level) : '',
    source: event.source ? String(event.source) : '',
  };
}

function normalizeRecordInput(event = {}) {
  if (typeof event === 'boolean') {
    return { success: event };
  }
  return event || {};
}

function matchEvent(event, filters = {}) {
  if (filters.language && event.language !== filters.language) return false;
  if (filters.provider && event.provider !== filters.provider) return false;
  if (filters.model && event.model !== filters.model) return false;
  if (filters.command && event.command !== filters.command) return false;
  return true;
}

function summarizeEvents(events = []) {
  const total = events.length;
  const success = events.filter((event) => Boolean(event.success)).length;
  return {
    total,
    success,
    failure: total - success,
    successRate: safeRate(success, total),
  };
}

function buildBreakdown(events = [], key = 'provider') {
  const map = new Map();
  for (const event of events) {
    const name = String(event[key] || 'unknown');
    const bucket = map.get(name) || { total: 0, success: 0 };
    bucket.total += 1;
    if (event.success) bucket.success += 1;
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, bucket] of map.entries()) {
    out[name] = {
      total: bucket.total,
      success: bucket.success,
      failure: bucket.total - bucket.success,
      successRate: safeRate(bucket.success, bucket.total),
    };
  }
  return out;
}

function topFromBreakdown(breakdown = {}, top = 5) {
  return Object.entries(breakdown)
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => (b.total - a.total) || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, Number(top) || 5));
}

export function recordFixOutcome(event = {}) {
  const history = readHistory();
  const next = normalizeEvent(normalizeRecordInput(event));
  history.events.push(next);
  if (history.events.length > MAX_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_ENTRIES);
  }
  writeHistory(history);
  return next;
}

export function listConfidenceEvents({ limit = 50, ...filters } = {}) {
  const history = readHistory();
  const events = history.events
    .filter((event) => matchEvent(event, filters))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
  return events;
}

export function getCalibration({ language, provider, model, command, windowDays = 30 } = {}) {
  const history = readHistory();
  const filtered = history.events.filter((event) => matchEvent(event, { language, provider, model, command }));
  const now = Date.now();
  const days = Math.max(1, Math.min(365, Number(windowDays) || 30));
  const windowMs = days * 24 * 60 * 60 * 1000;
  const current = filtered.filter((event) => parseTs(event.ts) >= (now - windowMs));
  const previous = filtered.filter((event) => {
    const ts = parseTs(event.ts);
    return ts < (now - windowMs) && ts >= (now - (windowMs * 2));
  });
  const totalStats = summarizeEvents(filtered);
  const currentStats = summarizeEvents(current);
  const previousStats = summarizeEvents(previous);
  const sample = currentStats.total >= 3 ? currentStats : totalStats;

  let adjustment = 0;
  if (sample.total >= 3) {
    adjustment = (sample.successRate - 0.5) * 0.28;
  }
  return {
    sampleSize: sample.total,
    successRate: Number(sample.successRate.toFixed(2)),
    adjustment: Number(adjustment.toFixed(3)),
    currentWindowDays: days,
    currentSampleSize: currentStats.total,
    currentSuccessRate: Number(currentStats.successRate.toFixed(2)),
    lastSampleSize: previousStats.total,
    lastSuccessRate: Number(previousStats.successRate.toFixed(2)),
    deltaSuccessRate: Number((currentStats.successRate - previousStats.successRate).toFixed(2)),
  };
}

export function calibrateConfidence(baseConfidence, meta = {}) {
  const baseScore = Number.isFinite(baseConfidence?.score) ? Number(baseConfidence.score) : 0.5;
  const calibration = getCalibration(meta);
  const adjusted = Math.max(0.05, Math.min(0.95, baseScore + calibration.adjustment));
  const level = adjusted >= 0.7 ? 'high' : adjusted >= 0.45 ? 'medium' : 'low';
  let reason = 'Insufficient history; using model-only confidence.';
  if (calibration.currentSampleSize >= 3) {
    reason = `Recent fix success ${Math.round(calibration.currentSuccessRate * 100)}% over ${calibration.currentSampleSize} runs (${calibration.currentWindowDays}d).`;
  } else if (calibration.sampleSize >= 3) {
    reason = `Historical fix success ${Math.round(calibration.successRate * 100)}% over ${calibration.sampleSize} runs.`;
  }
  if (calibration.lastSampleSize >= 3) {
    const prev = Math.round(calibration.lastSuccessRate * 100);
    const curr = Math.round(calibration.currentSuccessRate * 100);
    reason += ` Prior window ${prev}% -> current ${curr}% (${calibration.deltaSuccessRate >= 0 ? '+' : ''}${Math.round(calibration.deltaSuccessRate * 100)} pts).`;
  }

  return {
    ...baseConfidence,
    score: Number(adjusted.toFixed(2)),
    level,
    calibration: {
      ...calibration,
      reason,
    },
  };
}

export function getConfidenceHistorySummary(filters = {}) {
  return summarizeEvents(readHistory().events.filter((event) => matchEvent(event, filters)));
}

export function getConfidenceObservability({
  top = 5,
  recent = 25,
  language,
  provider,
  model,
  command,
} = {}) {
  const history = readHistory();
  const events = history.events.filter((event) => matchEvent(event, { language, provider, model, command }));
  const summary = summarizeEvents(events);
  const byProvider = buildBreakdown(events, 'provider');
  const byModel = buildBreakdown(events, 'model');
  const byLanguage = buildBreakdown(events, 'language');
  const byCommand = buildBreakdown(events, 'command');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      language: language || '',
      provider: provider || '',
      model: model || '',
      command: command || '',
    },
    summary: {
      ...summary,
      providers: Object.keys(byProvider).length,
      models: Object.keys(byModel).length,
      languages: Object.keys(byLanguage).length,
      commands: Object.keys(byCommand).length,
    },
    byProvider,
    byModel,
    byLanguage,
    byCommand,
    topProviders: topFromBreakdown(byProvider, top),
    topModels: topFromBreakdown(byModel, top),
    topCommands: topFromBreakdown(byCommand, top),
    recent: listConfidenceEvents({ limit: recent, language, provider, model, command }),
  };
}

export function clearConfidenceHistory() {
  writeHistory(emptyHistory());
}
