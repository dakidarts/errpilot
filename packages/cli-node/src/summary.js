/**
 * Batch summary analytics + observability history.
 */

import Conf from 'conf';

const MAX_HISTORY_ENTRIES = 800;

let summaryStore = null;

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

function getSummaryStore() {
  if (summaryStore) return summaryStore;
  try {
    summaryStore = new Conf({
      projectName: 'errpilot-summary',
    });
  } catch {
    summaryStore = createFallbackStore();
  }
  return summaryStore;
}

function bump(map, key) {
  if (!key) return;
  map[key] = (map[key] || 0) + 1;
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function top(map, limit = 5) {
  return Object.entries(map || {})
    .sort((a, b) => (Number(b[1]) - Number(a[1])) || String(a[0]).localeCompare(String(b[0])))
    .slice(0, Math.max(1, Number(limit) || 5))
    .map(([key, count]) => ({ key, count: Number(count) || 0 }));
}

function readHistory() {
  const data = getSummaryStore().get('history');
  return Array.isArray(data) ? data : [];
}

function writeHistory(events = []) {
  getSummaryStore().set('history', events);
}

function normalizeSummaryEvent(event = {}) {
  return {
    ts: event.ts ? new Date(event.ts).toISOString() : new Date().toISOString(),
    command: String(event.command || 'batch'),
    mode: String(event.mode || 'analyze'),
    provider: String(event.provider || 'mixed'),
    model: String(event.model || 'mixed'),
    total: Math.max(0, Math.floor(toFiniteNumber(event.total, 0))),
    languages: Math.max(0, Math.floor(toFiniteNumber(event.languages, 0))),
    errorTypes: Math.max(0, Math.floor(toFiniteNumber(event.errorTypes, 0))),
    files: Math.max(0, Math.floor(toFiniteNumber(event.files, 0))),
    avgConfidenceScore: Number(toFiniteNumber(event.avgConfidenceScore, 0).toFixed(2)),
    ci: Boolean(event.ci),
    topErrorType: String(event.topErrorType || ''),
    topLanguage: String(event.topLanguage || ''),
    topFile: String(event.topFile || ''),
    source: String(event.source || 'cli-node'),
  };
}

function recordSummaryEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeSummaryEvent(event);
  history.push(normalized);
  try {
    if (history.length > MAX_HISTORY_ENTRIES) {
      writeHistory(history.slice(history.length - MAX_HISTORY_ENTRIES));
    } else {
      writeHistory(history);
    }
  } catch {
    // Best effort only.
  }
  return normalized;
}

function matchEvent(event = {}, filters = {}) {
  const command = String(filters.command || '').trim();
  const mode = String(filters.mode || '').trim();
  const provider = String(filters.provider || '').trim();
  const model = String(filters.model || '').trim();
  if (command && String(event.command || '') !== command) return false;
  if (mode && String(event.mode || '') !== mode) return false;
  if (provider && String(event.provider || '') !== provider) return false;
  if (model && String(event.model || '') !== model) return false;
  return true;
}

function summarizeEvents(events = []) {
  const totalRuns = events.length;
  const totalItems = events.reduce((acc, item) => acc + (Number(item.total) || 0), 0);
  const avgItemsPerRun = totalRuns ? Number((totalItems / totalRuns).toFixed(2)) : 0;
  const avgConfidenceScore = totalRuns
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.avgConfidenceScore, 0), 0) / totalRuns).toFixed(2))
    : 0;
  const ciRuns = events.filter((item) => item.ci === true).length;
  const latest = events
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];
  return {
    totalRuns,
    totalItems,
    avgItemsPerRun,
    avgConfidenceScore,
    ciRuns,
    ciRate: totalRuns ? Number((ciRuns / totalRuns).toFixed(2)) : 0,
    commands: new Set(events.map((item) => String(item.command || 'batch'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
    providers: new Set(events.map((item) => String(item.provider || 'mixed'))).size,
    models: new Set(events.map((item) => String(item.model || 'mixed'))).size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'provider') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || { totalRuns: 0, totalItems: 0, avgConfidenceScore: 0 };
    bucket.totalRuns += 1;
    bucket.totalItems += Number(event.total) || 0;
    bucket.avgConfidenceScore += toFiniteNumber(event.avgConfidenceScore, 0);
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, item] of map.entries()) {
    const runs = Number(item.totalRuns) || 0;
    out[name] = {
      totalRuns: runs,
      totalItems: Number(item.totalItems) || 0,
      avgItemsPerRun: runs ? Number((item.totalItems / runs).toFixed(2)) : 0,
      avgConfidenceScore: runs ? Number((item.avgConfidenceScore / runs).toFixed(2)) : 0,
    };
  }
  return out;
}

function topFromBreakdown(data = {}, topN = 5) {
  return Object.entries(data)
    .map(([name, value]) => ({ name, ...(value || {}) }))
    .sort((a, b) => (Number(b.totalRuns) - Number(a.totalRuns)) || String(a.name).localeCompare(String(b.name)))
    .slice(0, Math.max(1, Number(topN) || 5));
}

export function listSummaryEvents({ limit = 50, command = '', mode = '', provider = '', model = '' } = {}) {
  return readHistory()
    .filter((event) => matchEvent(event, { command, mode, provider, model }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getSummaryObservability({
  top: topN = 5,
  recent = 25,
  command = '',
  mode = '',
  provider = '',
  model = '',
} = {}) {
  const events = readHistory().filter((event) => matchEvent(event, { command, mode, provider, model }));
  const summary = summarizeEvents(events);
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const byProvider = breakdown(events, 'provider');
  const byModel = breakdown(events, 'model');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      command: command || '',
      mode: mode || '',
      provider: provider || '',
      model: model || '',
    },
    summary,
    byCommand,
    byMode,
    byProvider,
    byModel,
    topCommands: topFromBreakdown(byCommand, topN),
    topProviders: topFromBreakdown(byProvider, topN),
    recent: listSummaryEvents({ limit: recent, command, mode, provider, model }),
  };
}

export function clearSummaryHistory() {
  writeHistory([]);
}

/**
 * Summarize analyses.
 * @param {Array<{ meta: object, sections: object, location?: object }>} items
 * @param {object} [options]
 * @returns {object}
 */
export function summarizeAnalyses(items = [], options = {}) {
  const byLanguage = {};
  const byErrorType = {};
  const byFile = {};
  const byProvider = {};
  const byModel = {};

  let confidenceSamples = 0;
  let confidenceScoreSum = 0;

  for (const item of items) {
    const meta = item.meta && typeof item.meta === 'object' ? item.meta : {};
    const sections = item.sections && typeof item.sections === 'object' ? item.sections : {};
    const location = item.location && typeof item.location === 'object' ? item.location : {};

    const lang = String(meta.language || '').trim();
    if (lang) bump(byLanguage, lang);

    const prov = String(meta.provider || '').trim();
    if (prov) bump(byProvider, prov);

    const mod = String(meta.model || '').trim();
    if (mod) bump(byModel, mod);

    const confidenceObj = meta.analysisConfidence && typeof meta.analysisConfidence === 'object' ? meta.analysisConfidence : null;
    const score = toFiniteNumber(confidenceObj?.score, NaN);
    if (Number.isFinite(score)) {
      confidenceSamples += 1;
      confidenceScoreSum += score;
    }

    const errorDetected = String(sections.error_detected || '').split('\n')[0].trim();
    if (errorDetected) bump(byErrorType, errorDetected);

    const file = String(location.file || '').trim();
    if (file) bump(byFile, file);
  }

  const summary = {
    total: items.length,
    byLanguage,
    byErrorType,
    byFile,
    byProvider,
    byModel,
    topLanguages: top(byLanguage),
    topErrorTypes: top(byErrorType),
    topFiles: top(byFile),
    topProviders: top(byProvider),
    topModels: top(byModel),
    avgConfidenceScore: confidenceSamples ? Number((confidenceScoreSum / confidenceSamples).toFixed(2)) : 0,
    confidenceSamples,
  };

  if (options.record !== false) {
    recordSummaryEvent({
      command: options.command || 'batch',
      mode: options.mode || 'analyze',
      provider: options.provider || (summary.topProviders[0]?.key || 'mixed'),
      model: options.model || (summary.topModels[0]?.key || 'mixed'),
      total: summary.total,
      languages: Object.keys(byLanguage).length,
      errorTypes: Object.keys(byErrorType).length,
      files: Object.keys(byFile).length,
      avgConfidenceScore: summary.avgConfidenceScore,
      ci: Boolean(options.ci),
      topErrorType: summary.topErrorTypes[0]?.key || '',
      topLanguage: summary.topLanguages[0]?.key || '',
      topFile: summary.topFiles[0]?.key || '',
      source: options.source || 'cli-node',
    });
  }

  return summary;
}
