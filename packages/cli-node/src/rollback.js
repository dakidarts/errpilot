import path from 'node:path';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'rollback-history.json');
const MAX_HISTORY_ENTRIES = 1200;

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_ROLLBACK_HISTORY_FILE || '').trim();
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

function safeToISOString(date) {
  try {
    return date.toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function normalizeEvent(event = {}) {
  return {
    ts: event.ts ? safeToISOString(new Date(event.ts)) : new Date().toISOString(),
    op: String(event.op || 'capture'),
    command: String(event.command || 'fix'),
    mode: String(event.mode || 'fix'),
    source: String(event.source || 'cli-node'),
    success: normalizeBool(event.success, true),
    touched: Math.max(0, Math.floor(toFiniteNumber(event.touched, 0))),
    existed: Math.max(0, Math.floor(toFiniteNumber(event.existed, 0))),
    restored: Math.max(0, Math.floor(toFiniteNumber(event.restored, 0))),
    removed: Math.max(0, Math.floor(toFiniteNumber(event.removed, 0))),
    bytesCaptured: Math.max(0, Math.floor(toFiniteNumber(event.bytesCaptured, 0))),
    bytesRestored: Math.max(0, Math.floor(toFiniteNumber(event.bytesRestored, 0))),
    unstage: normalizeBool(event.unstage, false),
    durationMs: Math.max(0, Math.floor(toFiniteNumber(event.durationMs, 0))),
    error: String(event.error || ''),
  };
}

export function recordRollbackEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeEvent(event);
  history.events.push(normalized);
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
  return normalized;
}

export function clearRollbackHistory() {
  writeHistory(emptyHistory());
}

function matchEvent(event, filters = {}) {
  const keys = ['op', 'command', 'mode', 'source'];
  for (const key of keys) {
    const expected = String(filters[key] || '').trim();
    if (!expected) continue;
    if (String(event[key] || '') !== expected) return false;
  }
  const boolKeys = ['success', 'unstage'];
  for (const key of boolKeys) {
    const expected = String(filters[key] || '').trim().toLowerCase();
    if (!expected) continue;
    if (expected === 'true' && event[key] !== true) return false;
    if (expected === 'false' && event[key] !== false) return false;
  }
  return true;
}

export function listRollbackEvents({
  limit = 50,
  op = '',
  command = '',
  mode = '',
  source = '',
  success = '',
  unstage = '',
} = {}) {
  return (readHistory().events || [])
    .filter((event) => matchEvent(event, { op, command, mode, source, success, unstage }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

function summarizeEvents(events = []) {
  const total = events.length;
  const success = events.filter((item) => item.success === true).length;
  const failed = total - success;
  const totalTouched = events.reduce((acc, item) => acc + toFiniteNumber(item.touched, 0), 0);
  const totalBytesCaptured = events.reduce((acc, item) => acc + toFiniteNumber(item.bytesCaptured, 0), 0);
  const totalBytesRestored = events.reduce((acc, item) => acc + toFiniteNumber(item.bytesRestored, 0), 0);
  const totalRemoved = events.reduce((acc, item) => acc + toFiniteNumber(item.removed, 0), 0);
  const totalRestored = events.reduce((acc, item) => acc + toFiniteNumber(item.restored, 0), 0);
  const avgTouched = total ? Number((totalTouched / total).toFixed(2)) : 0;
  const avgDurationMs = total
    ? Number((events.reduce((acc, item) => acc + toFiniteNumber(item.durationMs, 0), 0) / total).toFixed(2))
    : 0;
  const latest = events
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];
  return {
    total,
    success,
    failed,
    successRate: total ? Number((success / total).toFixed(3)) : 0,
    totalTouched,
    totalBytesCaptured,
    totalBytesRestored,
    totalRemoved,
    totalRestored,
    avgTouched,
    avgDurationMs,
    operations: new Set(events.map((item) => String(item.op || 'capture'))).size,
    commands: new Set(events.map((item) => String(item.command || 'fix'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'fix'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'op') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || {
      total: 0,
      success: 0,
      failed: 0,
      touched: 0,
      existed: 0,
      restored: 0,
      removed: 0,
      bytesCaptured: 0,
      bytesRestored: 0,
      durationMs: 0,
    };
    bucket.total += 1;
    if (event.success === true) bucket.success += 1;
    else bucket.failed += 1;
    bucket.touched += toFiniteNumber(event.touched, 0);
    bucket.existed += toFiniteNumber(event.existed, 0);
    bucket.restored += toFiniteNumber(event.restored, 0);
    bucket.removed += toFiniteNumber(event.removed, 0);
    bucket.bytesCaptured += toFiniteNumber(event.bytesCaptured, 0);
    bucket.bytesRestored += toFiniteNumber(event.bytesRestored, 0);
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
      avgTouched: item.total ? Number((item.touched / item.total).toFixed(2)) : 0,
      avgDurationMs: item.total ? Number((item.durationMs / item.total).toFixed(2)) : 0,
      totalTouched: item.touched,
      totalExisted: item.existed,
      totalRestored: item.restored,
      totalRemoved: item.removed,
      totalBytesCaptured: item.bytesCaptured,
      totalBytesRestored: item.bytesRestored,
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

export function getRollbackObservability({
  top = 5,
  recent = 25,
  op = '',
  command = '',
  mode = '',
  source = '',
  success = '',
  unstage = '',
} = {}) {
  const events = (readHistory().events || [])
    .filter((event) => matchEvent(event, { op, command, mode, source, success, unstage }));
  const byOp = breakdown(events, 'op');
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      op: op || '',
      command: command || '',
      mode: mode || '',
      source: source || '',
      success: success || '',
      unstage: unstage || '',
    },
    summary: summarizeEvents(events),
    byOp,
    byCommand,
    byMode,
    bySource,
    topOperations: topFromBreakdown(byOp, top, 'total'),
    topCommands: topFromBreakdown(byCommand, top, 'total'),
    topModes: topFromBreakdown(byMode, top, 'total'),
    topSources: topFromBreakdown(bySource, top, 'total'),
    recent: listRollbackEvents({
      limit: recent,
      op,
      command,
      mode,
      source,
      success,
      unstage,
    }),
  };
}

export function getTouchedDiffPaths(
  diffBody = '',
  {
    command = 'fix',
    mode = 'fix',
    source = 'cli-node',
    record = true,
  } = {},
) {
  const startedAt = Date.now();
  const paths = [];
  const seen = new Set();
  try {
    for (const line of String(diffBody).split('\n')) {
      if (!line.startsWith('+++ ')) continue;
      const raw = line.slice(4).trim();
      if (!raw || raw === '/dev/null') continue;
      const normalized = raw.replace(/^b\//, '');
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      paths.push(normalized);
    }
    if (record) {
      recordRollbackEvent({
        op: 'extract',
        command,
        mode,
        source,
        success: true,
        touched: paths.length,
        durationMs: Date.now() - startedAt,
      });
    }
    return paths;
  } catch (error) {
    if (record) {
      recordRollbackEvent({
        op: 'extract',
        command,
        mode,
        source,
        success: false,
        touched: paths.length,
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      });
    }
    throw error;
  }
}

function normalizeCaptureInput(input, context = {}) {
  if (Array.isArray(input)) {
    return input.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return getTouchedDiffPaths(String(input || ''), { ...context, record: false });
}

export function captureRollbackSnapshot(diffBodyOrPaths, baseDir = process.cwd(), options = {}) {
  let resolvedBaseDir = baseDir;
  let config = options;
  if (resolvedBaseDir && typeof resolvedBaseDir === 'object' && !Array.isArray(resolvedBaseDir)) {
    config = { ...resolvedBaseDir, ...options };
    resolvedBaseDir = resolvedBaseDir.baseDir || process.cwd();
  }
  const {
    command = 'fix',
    mode = 'fix',
    source = 'cli-node',
    record = true,
  } = config || {};
  const startedAt = Date.now();
  let touched = 0;
  let existed = 0;
  let bytesCaptured = 0;
  try {
    const paths = normalizeCaptureInput(diffBodyOrPaths, { command, mode, source });
    touched = paths.length;
    const base = path.resolve(resolvedBaseDir || process.cwd());
    const realBase = realpathSync(base);
    const snapshot = paths.map((relPath) => {
      const absPath = path.resolve(base, relPath);
      const rel = path.relative(base, absPath);
      if (rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error(`Refusing to snapshot path outside workspace: ${relPath}`);
      }
      // Existing symlinks (or symlinked parents) can point outside the
      // workspace even when the textual path looks safe.
      let probe = absPath;
      while (!existsSync(probe)) {
        const parent = path.dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
      const realProbe = realpathSync(probe);
      const realRel = path.relative(realBase, realProbe);
      if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
        throw new Error(`Refusing to snapshot symlink outside workspace: ${relPath}`);
      }
      if (existsSync(absPath) && lstatSync(absPath).isSymbolicLink()) {
        throw new Error(`Refusing to snapshot symlink: ${relPath}`);
      }
      if (!existsSync(absPath)) {
        return { relPath, absPath, existed: false, content: null };
      }
      const content = readFileSync(absPath);
      existed += 1;
      bytesCaptured += content.length;
      return { relPath, absPath, existed: true, content };
    });
    if (record) {
      recordRollbackEvent({
        op: 'capture',
        command,
        mode,
        source,
        success: true,
        touched,
        existed,
        bytesCaptured,
        durationMs: Date.now() - startedAt,
      });
    }
    return snapshot;
  } catch (error) {
    if (record) {
      recordRollbackEvent({
        op: 'capture',
        command,
        mode,
        source,
        success: false,
        touched,
        existed,
        bytesCaptured,
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      });
    }
    throw error;
  }
}

export function restoreRollbackSnapshot(
  snapshot,
  {
    unstage = false,
    command = 'fix',
    mode = 'fix',
    source = 'cli-node',
    record = true,
  } = {},
) {
  const startedAt = Date.now();
  if (!Array.isArray(snapshot) || snapshot.length === 0) {
    if (record) {
      recordRollbackEvent({
        op: 'restore',
        command,
        mode,
        source,
        success: true,
        unstage,
        touched: 0,
        durationMs: Date.now() - startedAt,
      });
    }
    return;
  }
  const touched = [];
  let restored = 0;
  let removed = 0;
  let bytesRestored = 0;
  for (const entry of snapshot) {
    touched.push(entry.relPath);
    if (entry.existed) {
      mkdirSync(path.dirname(entry.absPath), { recursive: true });
      const content = entry.content ?? Buffer.alloc(0);
      writeFileSync(entry.absPath, content);
      restored += 1;
      bytesRestored += Buffer.isBuffer(content) ? content.length : Buffer.byteLength(String(content || ''));
      continue;
    }
    if (existsSync(entry.absPath)) {
      try {
        unlinkSync(entry.absPath);
        removed += 1;
      } catch {
        // ignore cleanup failures
      }
    }
  }
  let success = true;
  let error = '';
  if (unstage && touched.length > 0) {
    const result = spawnSync('git', ['reset', '--', ...touched], { encoding: 'utf8' });
    if (result?.error) {
      success = false;
      error = result.error.message || String(result.error);
    } else if (typeof result?.status === 'number' && result.status !== 0) {
      success = false;
      const stderr = String(result.stderr || '').trim();
      error = stderr || `git reset exited with status ${result.status}`;
    }
  }
  if (record) {
    recordRollbackEvent({
      op: 'restore',
      command,
      mode,
      source,
      success,
      touched: touched.length,
      restored,
      removed,
      bytesRestored,
      unstage,
      durationMs: Date.now() - startedAt,
      error,
    });
  }
}
