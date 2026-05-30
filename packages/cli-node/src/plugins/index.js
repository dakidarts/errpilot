/**
 * Plugin loader + observability history.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyzePython, meta as pythonMeta } from './python.js';
import { analyzeJavaScript, meta as jsMeta } from './javascript.js';
import { analyzeRust, meta as rustMeta } from './rust.js';
import { analyzeGo, meta as goMeta } from './go.js';
import { analyzePhp, meta as phpMeta } from './php.js';
import { analyzeCSharp, meta as csharpMeta } from './csharp.js';
import { analyzeC, meta as cMeta } from './c.js';
import { analyzeRuby, meta as rubyMeta } from './ruby.js';
import { analyzeCpp, meta as cppMeta } from './cpp.js';
import { analyzeJava, meta as javaMeta } from './java.js';
import { analyzeDart, meta as dartMeta } from './dart.js';
import { analyzeKotlin, meta as kotlinMeta } from './kotlin.js';
import { analyzeSwift, meta as swiftMeta } from './swift.js';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'plugins-history.json');
const MAX_HISTORY_ENTRIES = 1000;

const plugins = [
  { meta: pythonMeta, analyze: analyzePython },
  { meta: jsMeta, analyze: analyzeJavaScript },
  { meta: rustMeta, analyze: analyzeRust },
  { meta: goMeta, analyze: analyzeGo },
  { meta: phpMeta, analyze: analyzePhp },
  { meta: csharpMeta, analyze: analyzeCSharp },
  { meta: cMeta, analyze: analyzeC },
  { meta: cppMeta, analyze: analyzeCpp },
  { meta: rubyMeta, analyze: analyzeRuby },
  { meta: javaMeta, analyze: analyzeJava },
  { meta: dartMeta, analyze: analyzeDart },
  { meta: kotlinMeta, analyze: analyzeKotlin },
  { meta: swiftMeta, analyze: analyzeSwift },
];

function resolveLanguage(language = '') {
  const text = String(language || '').trim().toLowerCase();
  if (text === 'typescript') return 'javascript';
  return text || 'unknown';
}

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_PLUGINS_HISTORY_FILE || '').trim();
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
    // Best effort only.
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

function normalizeBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  const key = String(value || '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(key)) return true;
  if (['0', 'false', 'no', 'off'].includes(key)) return false;
  return fallback;
}

function normalizeEvent(event = {}) {
  let ts = new Date().toISOString();
  if (event.ts) {
    try {
      const d = new Date(event.ts);
      if (Number.isFinite(d.getTime())) ts = d.toISOString();
    } catch {}
  }
  return {
    ts,
    command: String(event.command || 'analyze'),
    mode: String(event.mode || 'analyze'),
    source: String(event.source || 'cli-node'),
    language: String(event.language || 'unknown'),
    resolvedLanguage: String(event.resolvedLanguage || 'unknown'),
    pluginId: String(event.pluginId || ''),
    pluginName: String(event.pluginName || ''),
    matched: normalizeBool(event.matched, false),
    returned: normalizeBool(event.returned, false),
    success: normalizeBool(event.success, true),
    inputChars: Math.max(0, Math.floor(toFiniteNumber(event.inputChars, 0))),
    outputChars: Math.max(0, Math.floor(toFiniteNumber(event.outputChars, 0))),
    durationMs: Math.max(0, Math.floor(toFiniteNumber(event.durationMs, 0))),
    error: String(event.error || ''),
  };
}

export function recordPluginEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeEvent(event);
  history.events.push(normalized);
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
  return normalized;
}

export function clearPluginHistory() {
  writeHistory(emptyHistory());
}

function matchEvent(event, filters = {}) {
  const keys = ['command', 'mode', 'source', 'pluginId'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(event[key] || '') !== expected) return false;
  }
  const languageExpected = String(filters.language || '').trim().toLowerCase();
  if (languageExpected) {
    const resolvedLanguage = String(event.resolvedLanguage || event.language || '').trim().toLowerCase();
    if (resolvedLanguage !== languageExpected) return false;
  }
  const boolKeys = ['matched', 'returned', 'success'];
  for (const key of boolKeys) {
    const expected = String(filters[key] || '').trim().toLowerCase();
    if (!expected) continue;
    if (expected === 'true' && event[key] !== true) return false;
    if (expected === 'false' && event[key] !== false) return false;
  }
  return true;
}

export function listPluginEvents({
  limit = 50,
  command = '',
  mode = '',
  source = '',
  language = '',
  pluginId = '',
  matched = '',
  returned = '',
  success = '',
} = {}) {
  return (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, language, pluginId, matched, returned, success }))
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

function summarizeEvents(events = []) {
  const total = events.length;
  const matched = events.filter((item) => item.matched === true).length;
  const unmatched = total - matched;
  const returned = events.filter((item) => item.returned === true).length;
  const empty = total - returned;
  const success = events.filter((item) => item.success === true).length;
  const failed = total - success;
  const avgDurationMs = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.durationMs, 0), 0) / total).toFixed(2))
    : 0;
  const avgInputChars = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.inputChars, 0), 0) / total).toFixed(2))
    : 0;
  const avgOutputChars = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.outputChars, 0), 0) / total).toFixed(2))
    : 0;
  const latest = events.reduce((best, item) => {
    if (!best) return item;
    return parseTs(item.ts) > parseTs(best.ts) ? item : best;
  }, null);
  return {
    total,
    matched,
    unmatched,
    matchRate: total ? Number((matched / total).toFixed(3)) : 0,
    returned,
    empty,
    returnRate: total ? Number((returned / total).toFixed(3)) : 0,
    success,
    failed,
    successRate: total ? Number((success / total).toFixed(3)) : 0,
    avgDurationMs,
    avgInputChars,
    avgOutputChars,
    commands: new Set(events.map((item) => String(item.command || 'analyze'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    languages: new Set(events.map((item) => String(item.resolvedLanguage || 'unknown'))).size,
    plugins: new Set(events.map((item) => String(item.pluginId || '')).filter(Boolean)).size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'command') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || {
      total: 0,
      matched: 0,
      returned: 0,
      success: 0,
      failed: 0,
      inputChars: 0,
      outputChars: 0,
      durationMs: 0,
    };
    bucket.total += 1;
    if (event.matched === true) bucket.matched += 1;
    if (event.returned === true) bucket.returned += 1;
    if (event.success === true) bucket.success += 1;
    else bucket.failed += 1;
    bucket.inputChars += toFiniteNumber(event.inputChars, 0);
    bucket.outputChars += toFiniteNumber(event.outputChars, 0);
    bucket.durationMs += toFiniteNumber(event.durationMs, 0);
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, item] of map.entries()) {
    out[name] = {
      total: item.total,
      matched: item.matched,
      returned: item.returned,
      success: item.success,
      failed: item.failed,
      matchRate: item.total ? Number((item.matched / item.total).toFixed(3)) : 0,
      returnRate: item.total ? Number((item.returned / item.total).toFixed(3)) : 0,
      successRate: item.total ? Number((item.success / item.total).toFixed(3)) : 0,
      avgInputChars: item.total ? Number((item.inputChars / item.total).toFixed(2)) : 0,
      avgOutputChars: item.total ? Number((item.outputChars / item.total).toFixed(2)) : 0,
      avgDurationMs: item.total ? Number((item.durationMs / item.total).toFixed(2)) : 0,
    };
  }
  return out;
}

function topFromBreakdown(data = {}, top = 5, field = 'total') {
  return Object.entries(data)
    .map(([name, value]) => ({ name, ...(value || {}) }))
    .sort((a, b) => (Number(b[field]) - Number(a[field])) || String(a.name).localeCompare(String(b.name)))
    .slice(0, Math.max(1, Number(top) || 5));
}

export function getPluginObservability({
  top = 5,
  recent = 25,
  command = '',
  mode = '',
  source = '',
  language = '',
  pluginId = '',
  matched = '',
  returned = '',
  success = '',
} = {}) {
  const events = (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, language, pluginId, matched, returned, success }));
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  const byLanguage = breakdown(events, 'resolvedLanguage');
  const byPlugin = breakdown(events, 'pluginId');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      command: command || '',
      mode: mode || '',
      source: source || '',
      language: language || '',
      pluginId: pluginId || '',
      matched: matched || '',
      returned: returned || '',
      success: success || '',
    },
    summary: summarizeEvents(events),
    byCommand,
    byMode,
    bySource,
    byLanguage,
    byPlugin,
    topCommands: topFromBreakdown(byCommand, top, 'total'),
    topLanguages: topFromBreakdown(byLanguage, top, 'total'),
    topPlugins: topFromBreakdown(byPlugin, top, 'total'),
    topSources: topFromBreakdown(bySource, top, 'total'),
    recent: listPluginEvents({
      limit: recent,
      command,
      mode,
      source,
      language,
      pluginId,
      matched,
      returned,
      success,
    }),
  };
}

/**
 * Get the plugin for a detected language.
 * @param {string} language - The detected language
 * @returns {{ meta: object, analyze: function }|null}
 */
export function getPlugin(language) {
  const resolved = resolveLanguage(language);
  return plugins.find((p) => String(p.meta.language || '').toLowerCase() === resolved) || null;
}

/**
 * Run a plugin analysis on the error text.
 * @param {string} language - The detected language
 * @param {string} errorText - The raw error text
 * @param {object} [options]
 * @returns {string|null} Plugin context or null
 */
export function runPlugin(
  language,
  errorText,
  {
    command = 'analyze',
    mode = 'analyze',
    source = 'cli-node',
    record = false,
  } = {},
) {
  const startedAt = Date.now();
  const input = String(errorText ?? '');
  const resolvedLanguage = resolveLanguage(language || 'unknown');
  const plugin = getPlugin(language);
  if (!plugin) {
    if (record) {
      recordPluginEvent({
        command,
        mode,
        source,
        language: language || 'unknown',
        resolvedLanguage,
        pluginId: '',
        pluginName: '',
        matched: false,
        returned: false,
        success: true,
        inputChars: input.length,
        outputChars: 0,
        durationMs: Date.now() - startedAt,
      });
    }
    return null;
  }

  try {
    const result = plugin.analyze(errorText);
    const output = typeof result === 'string' ? result : '';
    const returned = Boolean(output.trim());
    if (record) {
      recordPluginEvent({
        command,
        mode,
        source,
        language: language || 'unknown',
        resolvedLanguage,
        pluginId: plugin.meta?.language || '',
        pluginName: plugin.meta?.name || '',
        matched: true,
        returned,
        success: true,
        inputChars: input.length,
        outputChars: output.length,
        durationMs: Date.now() - startedAt,
      });
    }
    return returned ? output : null;
  } catch (error) {
    if (record) {
      recordPluginEvent({
        command,
        mode,
        source,
        language: language || 'unknown',
        resolvedLanguage,
        pluginId: plugin.meta?.language || '',
        pluginName: plugin.meta?.name || '',
        matched: true,
        returned: false,
        success: false,
        inputChars: input.length,
        outputChars: 0,
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      });
    }
    // Plugin errors should not break the main flow
    return null;
  }
}

/**
 * List all available plugins.
 * @returns {Array<{ language: string, name: string }>}
 */
export function listPlugins() {
  return plugins.map((p) => p.meta);
}
