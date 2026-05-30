/**
 * Redaction utilities + observability history.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'redact-history.json');
const MAX_HISTORY_ENTRIES = 1000;

const DEFAULT_PATTERNS = [
  { label: 'openai_key', pattern: /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/g },
  { label: 'github_token', pattern: /gh(?:p|o|u|s|r)_[A-Za-z0-9]{30,}/g },
  { label: 'slack_token', pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { label: 'google_api_key', pattern: /AIza[0-9A-Za-z-_]{35}/g },
  { label: 'stripe_key', pattern: /sk_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { label: 'aws_access_key', pattern: /AKIA[0-9A-Z]{16}/g },
  { label: 'aws_secret_key', pattern: /(aws_secret_access_key)\s*[:=]\s*[A-Za-z0-9/+=]{40}/gi },
  { label: 'private_key', pattern: /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g },
  { label: 'jwt', pattern: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+/g },
  { label: 'bearer_token', pattern: /Bearer\s+[A-Za-z0-9._-]{20,}/gi },
  { label: 'password_kv', pattern: /(password|passwd|pwd|secret)\s*[:=]\s*[^\s]+/gi },
  { label: 'api_key_kv', pattern: /(api[_-]?key|token)\s*[:=]\s*[^\s]+/gi },
];

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_REDACT_HISTORY_FILE || '').trim();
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
    // Best-effort only.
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

function safeToISOString(value) {
  if (!value) return new Date().toISOString();
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
}

function normalizeBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  const key = String(value || '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(key)) return true;
  if (['0', 'false', 'no', 'off'].includes(key)) return false;
  return fallback;
}

function normalizeRuleHits(value = {}) {
  const out = {};
  for (const [name, count] of Object.entries(value || {})) {
    const clean = String(name || '').trim();
    if (!clean) continue;
    const num = Math.max(0, Math.floor(toFiniteNumber(count, 0)));
    if (num > 0) out[clean] = num;
  }
  return out;
}

function normalizeEvent(event = {}) {
  const ruleHits = normalizeRuleHits(event.ruleHits);
  return {
    ts: safeToISOString(event.ts),
    command: String(event.command || 'analyze'),
    mode: String(event.mode || 'analyze'),
    source: String(event.source || 'cli-node'),
    redactEnabled: normalizeBool(event.redactEnabled, true),
    redactEmails: normalizeBool(event.redactEmails, false),
    changed: normalizeBool(event.changed, false),
    inputChars: Math.max(0, Math.floor(toFiniteNumber(event.inputChars, 0))),
    outputChars: Math.max(0, Math.floor(toFiniteNumber(event.outputChars, 0))),
    redactedCount: Math.max(0, Math.floor(toFiniteNumber(event.redactedCount, 0))),
    ruleHits,
    success: normalizeBool(event.success, true),
    durationMs: Math.max(0, Math.floor(toFiniteNumber(event.durationMs, 0))),
    error: String(event.error || ''),
  };
}

function matchEvent(event, filters = {}) {
  const keys = ['command', 'mode', 'source'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(event[key] || '') !== expected) return false;
  }
  const boolKeys = ['redactEnabled', 'redactEmails', 'changed', 'success'];
  for (const key of boolKeys) {
    const expected = String(filters[key] || '').trim().toLowerCase();
    if (!expected) continue;
    if (expected === 'true' && event[key] !== true) return false;
    if (expected === 'false' && event[key] !== false) return false;
  }
  const rule = String(filters.rule || '').trim();
  if (rule && !toFiniteNumber(event.ruleHits?.[rule], 0)) return false;
  return true;
}

function summarizeEvents(events = []) {
  const total = events.length;
  const success = events.filter((item) => item.success === true).length;
  const failed = total - success;
  const enabled = events.filter((item) => item.redactEnabled === true).length;
  const disabled = total - enabled;
  const emailsEnabled = events.filter((item) => item.redactEmails === true).length;
  const changed = events.filter((item) => item.changed === true).length;
  const unchanged = total - changed;
  const totalRedactions = events.reduce((acc, item) => acc + (Number(item.redactedCount) || 0), 0);
  const inputChars = events.reduce((acc, item) => acc + (Number(item.inputChars) || 0), 0);
  const outputChars = events.reduce((acc, item) => acc + (Number(item.outputChars) || 0), 0);
  const avgDurationMs = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.durationMs, 0), 0) / total).toFixed(2))
    : 0;
  const ruleSet = new Set();
  for (const item of events) {
    for (const key of Object.keys(item.ruleHits || {})) ruleSet.add(key);
  }
  const latest = events
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];
  return {
    total,
    success,
    failed,
    successRate: total ? Number((success / total).toFixed(3)) : 0,
    enabled,
    disabled,
    enabledRate: total ? Number((enabled / total).toFixed(3)) : 0,
    emailsEnabled,
    emailRate: total ? Number((emailsEnabled / total).toFixed(3)) : 0,
    changed,
    unchanged,
    changedRate: total ? Number((changed / total).toFixed(3)) : 0,
    totalRedactions,
    avgRedactionsPerRun: total ? Number((totalRedactions / total).toFixed(2)) : 0,
    avgInputChars: total ? Number((inputChars / total).toFixed(2)) : 0,
    avgOutputChars: total ? Number((outputChars / total).toFixed(2)) : 0,
    avgDurationMs,
    commands: new Set(events.map((item) => String(item.command || 'analyze'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    rules: ruleSet.size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'command') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || {
      total: 0,
      success: 0,
      failed: 0,
      enabled: 0,
      disabled: 0,
      changed: 0,
      unchanged: 0,
      redactedCount: 0,
      inputChars: 0,
      outputChars: 0,
      durationMs: 0,
    };
    bucket.total += 1;
    if (event.success === true) bucket.success += 1;
    else bucket.failed += 1;
    if (event.redactEnabled === true) bucket.enabled += 1;
    else bucket.disabled += 1;
    if (event.changed === true) bucket.changed += 1;
    else bucket.unchanged += 1;
    bucket.redactedCount += Number(event.redactedCount) || 0;
    bucket.inputChars += Number(event.inputChars) || 0;
    bucket.outputChars += Number(event.outputChars) || 0;
    bucket.durationMs += toFiniteNumber(event.durationMs, 0);
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, item] of map.entries()) {
    out[name] = {
      total: item.total,
      success: item.success,
      failed: item.failed,
      successRate: item.total ? Number((item.success / item.total).toFixed(3)) : 0,
      enabled: item.enabled,
      disabled: item.disabled,
      enabledRate: item.total ? Number((item.enabled / item.total).toFixed(3)) : 0,
      changed: item.changed,
      unchanged: item.unchanged,
      changedRate: item.total ? Number((item.changed / item.total).toFixed(3)) : 0,
      totalRedactions: item.redactedCount,
      avgRedactions: item.total ? Number((item.redactedCount / item.total).toFixed(2)) : 0,
      avgInputChars: item.total ? Number((item.inputChars / item.total).toFixed(2)) : 0,
      avgOutputChars: item.total ? Number((item.outputChars / item.total).toFixed(2)) : 0,
      avgDurationMs: item.total ? Number((item.durationMs / item.total).toFixed(2)) : 0,
    };
  }
  return out;
}

function ruleBreakdown(events = []) {
  const map = new Map();
  for (const event of events) {
    const hits = event.ruleHits || {};
    for (const [name, countRaw] of Object.entries(hits)) {
      const count = Math.max(0, Math.floor(toFiniteNumber(countRaw, 0)));
      if (!count) continue;
      const bucket = map.get(name) || { total: 0, runs: 0 };
      bucket.total += count;
      bucket.runs += 1;
      map.set(name, bucket);
    }
  }
  const out = {};
  for (const [name, value] of map.entries()) {
    out[name] = {
      total: value.total,
      runs: value.runs,
      avgPerRun: value.runs ? Number((value.total / value.runs).toFixed(2)) : 0,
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

/**
 * Record a redaction event to observability history.
 * @param {object} event
 * @returns {object} The normalized event that was recorded.
 */
export function recordRedactEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeEvent(event);
  history.events.push(normalized);
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
  return normalized;
}

export function listRedactEvents({
  limit = 50,
  command = '',
  mode = '',
  source = '',
  redactEnabled = '',
  redactEmails = '',
  changed = '',
  success = '',
  rule = '',
} = {}) {
  return (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, redactEnabled, redactEmails, changed, success, rule }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getRedactObservability({
  top = 5,
  recent = 25,
  command = '',
  mode = '',
  source = '',
  redactEnabled = '',
  redactEmails = '',
  changed = '',
  success = '',
  rule = '',
} = {}) {
  const events = (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, redactEnabled, redactEmails, changed, success, rule }));
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  const byRule = ruleBreakdown(events);
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      command: command || '',
      mode: mode || '',
      source: source || '',
      redactEnabled: redactEnabled || '',
      redactEmails: redactEmails || '',
      changed: changed || '',
      success: success || '',
      rule: rule || '',
    },
    summary: summarizeEvents(events),
    byCommand,
    byMode,
    bySource,
    byRule,
    topCommands: topFromBreakdown(byCommand, top, 'total'),
    topSources: topFromBreakdown(bySource, top, 'total'),
    topRules: topFromBreakdown(byRule, top, 'total'),
    recent: listRedactEvents({
      limit: recent,
      command,
      mode,
      source,
      redactEnabled,
      redactEmails,
      changed,
      success,
      rule,
    }),
  };
}

export function clearRedactHistory() {
  writeHistory(emptyHistory());
}

/**
 * Redact sensitive values from a string.
 * @param {string} text
 * @param {object} options
 * @param {boolean} options.redactEnabled
 * @param {boolean} options.redactEmails
 * @param {boolean} options.record
 * @param {string} options.command
 * @param {string} options.mode
 * @param {string} options.source
 * @returns {{ redacted: string, redactedCount: number, ruleHits: Record<string, number>, changed: boolean }}
 */
export function redactText(
  text,
  {
    redactEnabled = true,
    redactEmails = false,
    record = false,
    command = 'analyze',
    mode = 'analyze',
    source = 'cli-node',
  } = {},
) {
  const startedAt = Date.now();
  const input = String(text ?? '');
  let redacted = input;
  let redactedCount = 0;
  const ruleHits = {};

  try {
    if (redactEnabled) {
      for (const rule of DEFAULT_PATTERNS) {
        const matches = redacted.match(rule.pattern);
        const hitCount = matches ? matches.length : 0;
        if (hitCount > 0) {
          ruleHits[rule.label] = (ruleHits[rule.label] || 0) + hitCount;
          redactedCount += hitCount;
        }
        redacted = redacted.replace(rule.pattern, `[REDACTED:${rule.label}]`);
      }

      if (redactEmails) {
        const matches = redacted.match(EMAIL_PATTERN);
        const hitCount = matches ? matches.length : 0;
        if (hitCount > 0) {
          ruleHits.email = (ruleHits.email || 0) + hitCount;
          redactedCount += hitCount;
        }
        redacted = redacted.replace(EMAIL_PATTERN, '[REDACTED:email]');
      }
    }

    if (record) {
      recordRedactEvent({
        command,
        mode,
        source,
        redactEnabled: Boolean(redactEnabled),
        redactEmails: Boolean(redactEmails),
        changed: redacted !== input,
        inputChars: input.length,
        outputChars: redacted.length,
        redactedCount,
        ruleHits,
        success: true,
        durationMs: Date.now() - startedAt,
      });
    }
    return { redacted, redactedCount, ruleHits, changed: redacted !== input };
  } catch (error) {
    if (record) {
      recordRedactEvent({
        command,
        mode,
        source,
        redactEnabled: Boolean(redactEnabled),
        redactEmails: Boolean(redactEmails),
        changed: false,
        inputChars: input.length,
        outputChars: input.length,
        redactedCount: 0,
        ruleHits: {},
        success: false,
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      });
    }
    throw error;
  }
}
