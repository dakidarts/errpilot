/**
 * Batch log ingestion helpers + observability.
 */

import Conf from 'conf';

const START_PATTERNS = [
  /Traceback \(most recent call last\)/,
  /^\w*Error:/m,
  /^\w*Warning:/m,
  /error\[E\d{4}\]/i,
  /Exception in thread/i,
  /^panic:/i,
  /runtime error:/i,
  /UnhandledPromiseRejection/i,
  /ERR_MODULE_NOT_FOUND/i,
  /Cannot find module/i,
  /error TS\d+/i,
  /TypeError:/i,
  /ReferenceError:/i,
  /SyntaxError:/i,
];

const TRACEBACK_START_PATTERN = /Traceback \(most recent call last\)/;
const TRACEBACK_END_PATTERN = /^(INFO|DEBUG|WARN|WARNING|ERROR|TRACE)\b/i;
const MAX_HISTORY_ENTRIES = 1000;

let batchStore = null;

function createFallbackStore() {
  const data = new Map();
  return {
    get(key) {
      return data.get(key);
    },
    set(key, value) {
      data.set(key, value);
    },
    has(key) {
      return data.has(key);
    },
    delete(key) {
      return data.delete(key);
    },
  };
}

function getBatchStore() {
  if (batchStore) return batchStore;
  try {
    batchStore = new Conf({ projectName: 'errpilot-batch' });
  } catch {
    batchStore = createFallbackStore();
  }
  return batchStore;
}

function readHistory() {
  const data = getBatchStore().get('history');
  return Array.isArray(data) ? data : [];
}

function writeHistory(events = []) {
  getBatchStore().set('history', events);
}

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function clampInt(value, fallback, min = 1) {
  const num = Math.floor(toFiniteNumber(value, fallback));
  return Math.max(min, num);
}

function bump(map, key) {
  if (!key) return;
  map[key] = (map[key] || 0) + 1;
}

function topMap(map = {}, limit = 5) {
  return Object.entries(map)
    .sort((a, b) => (Number(b[1]) - Number(a[1])) || String(a[0]).localeCompare(String(b[0])))
    .slice(0, Math.max(1, Number(limit) || 5))
    .map(([key, count]) => ({ key, count: Number(count) || 0 }));
}

function inferErrorType(block = '') {
  const firstLine = String(block || '').split('\n')[0].trim();
  if (!firstLine) return '';
  const typed = firstLine.match(/\b([A-Za-z_]\w*(?:Error|Exception|Warning))\b/);
  if (typed?.[1]) return typed[1];
  if (/^panic:/i.test(firstLine)) return 'panic';
  if (/error\s*TS\d+/i.test(firstLine)) return 'TypeScriptError';
  if (/error\[E\d{4}\]/i.test(firstLine)) return 'RustError';
  if (/runtime error:/i.test(firstLine)) return 'RuntimeError';
  if (/Cannot find module|ERR_MODULE_NOT_FOUND/i.test(firstLine)) return 'ModuleResolutionError';
  return firstLine.slice(0, 80);
}

function normalizeBatchEvent(event = {}) {
  let ts = new Date().toISOString();
  if (event.ts) {
    const parsed = new Date(event.ts);
    if (Number.isFinite(parsed.getTime())) {
      ts = parsed.toISOString();
    }
  }
  return {
    ts,
    command: String(event.command || 'batch'),
    mode: String(event.mode || 'analyze'),
    source: String(event.source || 'cli-node'),
    totalInputs: Math.max(0, Math.floor(toFiniteNumber(event.totalInputs, 0))),
    totalLines: Math.max(0, Math.floor(toFiniteNumber(event.totalLines, 0))),
    totalBlocks: Math.max(0, Math.floor(toFiniteNumber(event.totalBlocks, 0))),
    startMatches: Math.max(0, Math.floor(toFiniteNumber(event.startMatches, 0))),
    tracebackStarts: Math.max(0, Math.floor(toFiniteNumber(event.tracebackStarts, 0))),
    truncatedBlocks: Math.max(0, Math.floor(toFiniteNumber(event.truncatedBlocks, 0))),
    fallbackInputs: Math.max(0, Math.floor(toFiniteNumber(event.fallbackInputs, 0))),
    avgLinesPerBlock: Number(toFiniteNumber(event.avgLinesPerBlock, 0).toFixed(2)),
    maxBlocks: Math.max(0, Math.floor(toFiniteNumber(event.maxBlocks, 0))),
    maxLinesPerBlock: Math.max(0, Math.floor(toFiniteNumber(event.maxLinesPerBlock, 0))),
    topErrorType: String(event.topErrorType || ''),
  };
}

export function recordBatchEvent(event = {}) {
  const history = readHistory();
  const normalized = normalizeBatchEvent(event);
  history.push(normalized);
  if (history.length > MAX_HISTORY_ENTRIES) {
    writeHistory(history.slice(history.length - MAX_HISTORY_ENTRIES));
    return normalized;
  }
  writeHistory(history);
  return normalized;
}

function matchEvent(event = {}, filters = {}) {
  const command = String(filters.command || '').trim();
  const mode = String(filters.mode || '').trim();
  const source = String(filters.source || '').trim();
  if (command && String(event.command || '') !== command) return false;
  if (mode && String(event.mode || '') !== mode) return false;
  if (source && String(event.source || '') !== source) return false;
  return true;
}

function summarizeBatchEvents(events = []) {
  const totalRuns = events.length;
  const totalInputs = events.reduce((acc, item) => acc + (Number(item.totalInputs) || 0), 0);
  const totalLines = events.reduce((acc, item) => acc + (Number(item.totalLines) || 0), 0);
  const totalBlocks = events.reduce((acc, item) => acc + (Number(item.totalBlocks) || 0), 0);
  const startMatches = events.reduce((acc, item) => acc + (Number(item.startMatches) || 0), 0);
  const tracebackStarts = events.reduce((acc, item) => acc + (Number(item.tracebackStarts) || 0), 0);
  const truncatedBlocks = events.reduce((acc, item) => acc + (Number(item.truncatedBlocks) || 0), 0);
  const fallbackInputs = events.reduce((acc, item) => acc + (Number(item.fallbackInputs) || 0), 0);
  const latest = events
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))[0];

  return {
    totalRuns,
    totalInputs,
    totalLines,
    totalBlocks,
    startMatches,
    tracebackStarts,
    truncatedBlocks,
    fallbackInputs,
    avgInputsPerRun: totalRuns ? Number((totalInputs / totalRuns).toFixed(2)) : 0,
    avgBlocksPerRun: totalRuns ? Number((totalBlocks / totalRuns).toFixed(2)) : 0,
    avgLinesPerBlock: totalBlocks ? Number((totalLines / totalBlocks).toFixed(2)) : 0,
    truncationRate: totalBlocks ? Number((truncatedBlocks / totalBlocks).toFixed(3)) : 0,
    commands: new Set(events.map((item) => String(item.command || 'batch'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    lastSeen: latest?.ts || '',
  };
}

function breakdown(events = [], key = 'command') {
  const map = new Map();
  for (const event of events) {
    const name = String(event?.[key] || 'unknown');
    const bucket = map.get(name) || {
      totalRuns: 0,
      totalInputs: 0,
      totalBlocks: 0,
      totalLines: 0,
      truncatedBlocks: 0,
    };
    bucket.totalRuns += 1;
    bucket.totalInputs += Number(event.totalInputs) || 0;
    bucket.totalBlocks += Number(event.totalBlocks) || 0;
    bucket.totalLines += Number(event.totalLines) || 0;
    bucket.truncatedBlocks += Number(event.truncatedBlocks) || 0;
    map.set(name, bucket);
  }
  const out = {};
  for (const [name, item] of map.entries()) {
    const blocks = Number(item.totalBlocks) || 0;
    out[name] = {
      totalRuns: Number(item.totalRuns) || 0,
      totalInputs: Number(item.totalInputs) || 0,
      totalBlocks: blocks,
      avgBlocksPerRun: item.totalRuns ? Number((item.totalBlocks / item.totalRuns).toFixed(2)) : 0,
      avgLinesPerBlock: blocks ? Number((item.totalLines / blocks).toFixed(2)) : 0,
      truncationRate: blocks ? Number((item.truncatedBlocks / blocks).toFixed(3)) : 0,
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

export function clearBatchHistory() {
  writeHistory([]);
}

export function listBatchEvents({ limit = 50, command = '', mode = '', source = '' } = {}) {
  return readHistory()
    .filter((event) => matchEvent(event, { command, mode, source }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getBatchObservability({
  top: topN = 5,
  recent = 25,
  command = '',
  mode = '',
  source = '',
} = {}) {
  const events = readHistory().filter((event) => matchEvent(event, { command, mode, source }));
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      command: command || '',
      mode: mode || '',
      source: source || '',
    },
    summary: summarizeBatchEvents(events),
    byCommand,
    byMode,
    bySource,
    topCommands: topFromBreakdown(byCommand, topN),
    topSources: topFromBreakdown(bySource, topN),
    recent: listBatchEvents({ limit: recent, command, mode, source }),
  };
}

/**
 * Extract error blocks + stats from a single log text.
 * @param {string} text
 * @param {object} options
 * @param {number} options.maxBlocks
 * @param {number} options.maxLinesPerBlock
 * @returns {{ blocks: string[], stats: object }}
 */
export function extractErrorBlocksDetailed(
  text,
  { maxBlocks = 20, maxLinesPerBlock = 120 } = {},
) {
  const safeText = String(text || '');
  const safeMaxBlocks = clampInt(maxBlocks, 20);
  const safeMaxLinesPerBlock = clampInt(maxLinesPerBlock, 120);
  const lines = safeText.split('\n');
  const startIndexes = [];
  let inTraceback = false;
  let startMatches = 0;
  let tracebackStarts = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (TRACEBACK_START_PATTERN.test(line)) {
      inTraceback = true;
      startIndexes.push(i);
      startMatches += 1;
      tracebackStarts += 1;
      continue;
    }

    if (inTraceback) {
      const tracebackEnded = line.trim() === '' || TRACEBACK_END_PATTERN.test(line);
      if (!tracebackEnded) continue;
      inTraceback = false;
    }

    if (START_PATTERNS.some((pattern) => pattern.test(line))) {
      startIndexes.push(i);
      startMatches += 1;
    }
  }

  if (startIndexes.length === 0) {
    const trimmed = safeText.trim();
    const block = trimmed ? [trimmed] : [];
    return {
      blocks: block,
      stats: {
        totalLines: lines.length,
        startMatches,
        tracebackStarts,
        truncatedBlocks: 0,
        fallbackUsed: block.length > 0,
        maxBlocks: safeMaxBlocks,
        maxLinesPerBlock: safeMaxLinesPerBlock,
        avgBlockLines: block.length > 0 ? trimmed.split('\n').length : 0,
        maxBlockLines: block.length > 0 ? trimmed.split('\n').length : 0,
      },
    };
  }

  const blocks = [];
  let truncatedBlocks = 0;
  let lineSum = 0;
  let maxBlockLines = 0;

  for (let i = 0; i < startIndexes.length; i++) {
    if (blocks.length >= safeMaxBlocks) break;
    const start = startIndexes[i];
    const end = i + 1 < startIndexes.length ? startIndexes[i + 1] : lines.length;
    const rawLen = Math.max(0, end - start);
    const boundedEnd = Math.min(end, start + safeMaxLinesPerBlock);
    if (rawLen > safeMaxLinesPerBlock) truncatedBlocks += 1;
    const slice = lines.slice(start, boundedEnd);
    const block = slice.join('\n').trim();
    if (!block) continue;
    const blockLines = block.split('\n').length;
    lineSum += blockLines;
    maxBlockLines = Math.max(maxBlockLines, blockLines);
    blocks.push(block);
  }

  return {
    blocks,
    stats: {
      totalLines: lines.length,
      startMatches,
      tracebackStarts,
      truncatedBlocks,
      fallbackUsed: false,
      maxBlocks: safeMaxBlocks,
      maxLinesPerBlock: safeMaxLinesPerBlock,
      avgBlockLines: blocks.length ? Number((lineSum / blocks.length).toFixed(2)) : 0,
      maxBlockLines,
    },
  };
}

/**
 * Backward-compatible extraction API.
 * @param {string} text
 * @param {object} options
 * @returns {string[]}
 */
export function extractErrorBlocks(text, options = {}) {
  return extractErrorBlocksDetailed(text, options).blocks;
}

/**
 * Extract and summarize blocks from multiple inputs.
 * @param {Array<{source?: string, text?: string} | string>} inputs
 * @param {object} options
 * @returns {{blocks: string[], details: object[], summary: object}}
 */
export function extractBatchFromInputs(inputs = [], options = {}) {
  const safeMaxBlocks = clampInt(options.maxBlocks, 20);
  const safeMaxLinesPerBlock = clampInt(options.maxLinesPerBlock, 120);
  const rows = Array.isArray(inputs) ? inputs : [];
  const details = [];
  const blocks = [];
  const byErrorType = {};
  let totalLines = 0;
  let startMatches = 0;
  let tracebackStarts = 0;
  let truncatedBlocks = 0;
  let fallbackInputs = 0;

  for (let idx = 0; idx < rows.length; idx++) {
    if (blocks.length >= safeMaxBlocks) break;
    const item = rows[idx];
    const source = typeof item === 'string'
      ? `input-${idx + 1}`
      : String(item?.source || `input-${idx + 1}`);
    const text = typeof item === 'string' ? item : String(item?.text || '');
    const remaining = safeMaxBlocks - blocks.length;
    const parsed = extractErrorBlocksDetailed(text, {
      maxBlocks: remaining,
      maxLinesPerBlock: safeMaxLinesPerBlock,
    });
    blocks.push(...parsed.blocks);
    totalLines += Number(parsed.stats.totalLines) || 0;
    startMatches += Number(parsed.stats.startMatches) || 0;
    tracebackStarts += Number(parsed.stats.tracebackStarts) || 0;
    truncatedBlocks += Number(parsed.stats.truncatedBlocks) || 0;
    if (parsed.stats.fallbackUsed) fallbackInputs += 1;
    for (const block of parsed.blocks) {
      bump(byErrorType, inferErrorType(block));
    }
    details.push({
      source,
      blockCount: parsed.blocks.length,
      lineCount: Number(parsed.stats.totalLines) || 0,
      startMatches: Number(parsed.stats.startMatches) || 0,
      tracebackStarts: Number(parsed.stats.tracebackStarts) || 0,
      truncatedBlocks: Number(parsed.stats.truncatedBlocks) || 0,
      fallbackUsed: Boolean(parsed.stats.fallbackUsed),
    });
  }

  const summary = {
    totalInputs: details.length,
    totalBlocks: blocks.length,
    totalLines,
    startMatches,
    tracebackStarts,
    truncatedBlocks,
    fallbackInputs,
    avgLinesPerBlock: blocks.length ? Number((totalLines / blocks.length).toFixed(2)) : 0,
    maxBlocks: safeMaxBlocks,
    maxLinesPerBlock: safeMaxLinesPerBlock,
    topErrorTypes: topMap(byErrorType),
  };

  if (options.record !== false) {
    recordBatchEvent({
      command: options.command || 'batch',
      mode: options.mode || 'analyze',
      source: options.source || 'cli-node',
      totalInputs: summary.totalInputs,
      totalLines: summary.totalLines,
      totalBlocks: summary.totalBlocks,
      startMatches: summary.startMatches,
      tracebackStarts: summary.tracebackStarts,
      truncatedBlocks: summary.truncatedBlocks,
      fallbackInputs: summary.fallbackInputs,
      avgLinesPerBlock: summary.avgLinesPerBlock,
      maxBlocks: summary.maxBlocks,
      maxLinesPerBlock: summary.maxLinesPerBlock,
      topErrorType: summary.topErrorTypes[0]?.key || '',
    });
  }

  return { blocks, details, summary };
}
