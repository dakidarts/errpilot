/**
 * Context builder for analyze/run modes + observability history.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_MAX_FILES = 4;
const DEFAULT_MAX_BYTES = 200000;
const DEFAULT_CONTEXT_LINES = 80;
const DEFAULT_HISTORY_FILE = path.join(os.homedir(), '.errpilot', 'context-history.json');
const MAX_HISTORY_ENTRIES = 1000;

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.venv',
  '.tox',
  '__pycache__',
]);

const CODE_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx',
  '.py', '.rb', '.php', '.go', '.rs',
  '.java', '.kt', '.swift', '.dart',
  '.c', '.h', '.cpp', '.hpp', '.cs',
  '.json', '.yml', '.yaml',
]);

const KEY_FILES = new Set([
  'package.json',
  'tsconfig.json',
  'Cargo.toml',
  'go.mod',
  'go.sum',
  'pyproject.toml',
  'requirements.txt',
  'Pipfile',
  'Gemfile',
  'composer.json',
  'Makefile',
  'CMakeLists.txt',
  'build.gradle',
  'settings.gradle',
  'gradle.properties',
  'pom.xml',
  'Podfile',
  'pubspec.yaml',
]);

function resolveHistoryFile() {
  const override = String(process.env.ERRPILOT_CONTEXT_HISTORY_FILE || '').trim();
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

function toFiniteNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseTs(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function normalizeStrategy(value) {
  const normalized = String(value || 'none');
  return ['none', 'files', 'directories', 'mixed'].includes(normalized) ? normalized : 'none';
}

function normalizeMode(value) {
  const mode = String(value || 'analyze');
  return ['analyze', 'fix', 'maintenance'].includes(mode) ? mode : 'analyze';
}

function normalizeSuccess(value) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return Boolean(value);
  if (typeof value === 'string') {
    const lowered = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(lowered)) return true;
    if (['0', 'false', 'no', 'off'].includes(lowered)) return false;
  }
  return true;
}

function normalizeContextEvent(event = {}) {
  return {
    ts: event.ts ? new Date(event.ts).toISOString() : new Date().toISOString(),
    command: String(event.command || 'analyze'),
    mode: normalizeMode(event.mode),
    source: String(event.source || 'cli-node'),
    strategy: normalizeStrategy(event.strategy),
    pathCount: Math.max(0, Math.floor(toFiniteNumber(event.pathCount, 0))),
    roots: Math.max(0, Math.floor(toFiniteNumber(event.roots, 0))),
    filesIncluded: Math.max(0, Math.floor(toFiniteNumber(event.filesIncluded, 0))),
    missing: Math.max(0, Math.floor(toFiniteNumber(event.missing, 0))),
    totalBytes: Math.max(0, Math.floor(toFiniteNumber(event.totalBytes, 0))),
    avgBytesPerFile: Math.max(0, Number(toFiniteNumber(event.avgBytesPerFile, 0).toFixed(2))),
    fullFiles: Math.max(0, Math.floor(toFiniteNumber(event.fullFiles, 0))),
    snippetFiles: Math.max(0, Math.floor(toFiniteNumber(event.snippetFiles, 0))),
    truncatedFiles: Math.max(0, Math.floor(toFiniteNumber(event.truncatedFiles, 0))),
    contextChars: Math.max(0, Math.floor(toFiniteNumber(event.contextChars, 0))),
    detectionChars: Math.max(0, Math.floor(toFiniteNumber(event.detectionChars, 0))),
    maxFiles: Math.max(0, Math.floor(toFiniteNumber(event.maxFiles, 0))),
    contextLines: Math.max(0, Math.floor(toFiniteNumber(event.contextLines, 0))),
    maxBytes: Math.max(0, Math.floor(toFiniteNumber(event.maxBytes, 0))),
    success: normalizeSuccess(event.success),
    durationMs: Math.max(0, Math.floor(toFiniteNumber(event.durationMs, 0))),
    error: String(event.error || ''),
  };
}

export function recordContextEvent(event = {}) {
  const history = readHistory();
  history.events.push(normalizeContextEvent(event));
  if (history.events.length > MAX_HISTORY_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_HISTORY_ENTRIES);
  }
  writeHistory(history);
}

function matchEvent(event, filters = {}) {
  const keys = ['command', 'mode', 'source', 'strategy'];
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
  const totalFilesIncluded = events.reduce((acc, item) => acc + (Number(item.filesIncluded) || 0), 0);
  const totalMissing = events.reduce((acc, item) => acc + (Number(item.missing) || 0), 0);
  const totalBytes = events.reduce((acc, item) => acc + (Number(item.totalBytes) || 0), 0);
  const avgFilesPerRun = total ? Number((totalFilesIncluded / total).toFixed(2)) : 0;
  const avgMissingPerRun = total ? Number((totalMissing / total).toFixed(2)) : 0;
  const avgBytesPerRun = total ? Number((totalBytes / total).toFixed(2)) : 0;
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
    totalFilesIncluded,
    totalMissing,
    totalBytes,
    avgFilesPerRun,
    avgMissingPerRun,
    avgBytesPerRun,
    avgDurationMs,
    commands: new Set(events.map((item) => String(item.command || 'analyze'))).size,
    modes: new Set(events.map((item) => String(item.mode || 'analyze'))).size,
    sources: new Set(events.map((item) => String(item.source || 'cli-node'))).size,
    strategies: new Set(events.map((item) => String(item.strategy || 'none'))).size,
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
      filesIncluded: 0,
      missing: 0,
      totalBytes: 0,
      durationMs: 0,
    };
    bucket.total += 1;
    if (event.success === true) bucket.success += 1;
    else bucket.failed += 1;
    bucket.filesIncluded += Number(event.filesIncluded) || 0;
    bucket.missing += Number(event.missing) || 0;
    bucket.totalBytes += Number(event.totalBytes) || 0;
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
      avgFilesIncluded: item.total ? Number((item.filesIncluded / item.total).toFixed(2)) : 0,
      avgMissing: item.total ? Number((item.missing / item.total).toFixed(2)) : 0,
      avgBytesPerRun: item.total ? Number((item.totalBytes / item.total).toFixed(2)) : 0,
      avgDurationMs: item.total ? Number((item.durationMs / item.total).toFixed(2)) : 0,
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

export function listContextEvents({
  limit = 50,
  command = '',
  mode = '',
  source = '',
  strategy = '',
  success = '',
} = {}) {
  return (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, strategy, success }))
    .slice()
    .sort((a, b) => parseTs(b.ts) - parseTs(a.ts))
    .slice(0, Math.max(1, Number(limit) || 50));
}

export function getContextObservability({
  top = 5,
  recent = 25,
  command = '',
  mode = '',
  source = '',
  strategy = '',
  success = '',
} = {}) {
  const events = (readHistory().events || [])
    .filter((event) => matchEvent(event, { command, mode, source, strategy, success }));
  const byCommand = breakdown(events, 'command');
  const byMode = breakdown(events, 'mode');
  const bySource = breakdown(events, 'source');
  const byStrategy = breakdown(events, 'strategy');
  return {
    generatedAt: new Date().toISOString(),
    filters: {
      command: command || '',
      mode: mode || '',
      source: source || '',
      strategy: strategy || '',
      success: success || '',
    },
    summary: summarizeEvents(events),
    byCommand,
    byMode,
    bySource,
    byStrategy,
    topCommands: topFromBreakdown(byCommand, top),
    topModes: topFromBreakdown(byMode, top),
    topSources: topFromBreakdown(bySource, top),
    topStrategies: topFromBreakdown(byStrategy, top),
    recent: listContextEvents({
      limit: recent,
      command,
      mode,
      source,
      strategy,
      success,
    }),
  };
}

export function clearContextHistory() {
  writeHistory(emptyHistory());
}

function formatNumberedLines(lines, startLine) {
  const width = String(startLine + lines.length - 1).length;
  return lines
    .map((line, i) => `${String(startLine + i).padStart(width, ' ')} | ${line}`)
    .join('\n');
}

async function readFileContext(resolvedPath, options = {}) {
  const stats = await stat(resolvedPath);
  const maxBytes = Number(options.contextMaxBytes ?? options.maxFileBytes ?? DEFAULT_MAX_BYTES);
  const forceFull = options.fullFile === true;
  const forceSnippet = options.snippet === true;
  const includeFull = forceFull || (!forceSnippet && stats.size <= maxBytes);

  if (includeFull) {
    const buffer = await readFile(resolvedPath);
    const content = buffer.toString('utf8');
    const lines = content.split('\n');
    return {
      mode: 'full',
      startLine: 1,
      endLine: lines.length,
      content: formatNumberedLines(lines, 1),
      totalLines: lines.length,
      truncated: false,
      sizeBytes: stats.size,
    };
  }

  const contextLines = Math.max(5, Number(options.contextLines ?? DEFAULT_CONTEXT_LINES));
  const maxLines = contextLines * 2;
  const snippet = await readSnippetFromStream(resolvedPath, maxLines, maxBytes);

  return {
    mode: 'snippet',
    startLine: 1,
    endLine: snippet.endLine,
    content: formatNumberedLines(snippet.lines, 1),
    totalLines: snippet.totalLines,
    truncated: snippet.truncated,
    sizeBytes: stats.size,
  };
}

async function readSnippetFromStream(resolvedPath, maxLines, maxBytes) {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(resolvedPath);
    let buffer = '';
    let lines = [];
    let bytes = 0;
    let truncated = false;
    let totalLines = 0;

    stream.on('data', (chunk) => {
      bytes += chunk.length;
      buffer += chunk.toString('utf8');
      const parts = buffer.split('\n');
      buffer = parts.pop() || '';
      for (const line of parts) {
        totalLines += 1;
        if (lines.length < maxLines) {
          lines.push(line);
        }
      }
      if (lines.length >= maxLines || bytes >= maxBytes) {
        if (bytes >= maxBytes) truncated = true;
        stream.destroy();
      }
    });

    let settled = false;
    stream.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    stream.on('close', () => {
      if (settled) return;
      settled = true;
      if (buffer && lines.length < maxLines) {
        totalLines += 1;
        lines.push(buffer);
      }
      resolve({
        lines,
        endLine: lines.length,
        totalLines,
        truncated,
      });
    });
  });
}

async function collectFilesFromDir(root, maxFiles) {
  const queue = [root];
  const files = [];

  while (queue.length && files.length < maxFiles) {
    const current = queue.shift();
    let entries = [];
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      const name = entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(name)) continue;
        queue.push(path.join(current, name));
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext)) continue;
      files.push(path.join(current, name));
    }
  }

  return files;
}

function normalizePath(input) {
  if (!input) return '';
  const cleaned = input.replace(/\\/g, '/').trim();
  if (cleaned.startsWith('~/') || cleaned === '~') {
    return path.join(os.homedir(), cleaned.slice(2));
  }
  return cleaned;
}

function inferStrategy(uniquePaths = [], roots = []) {
  if (!uniquePaths.length) return 'none';
  if (!roots.length) return 'files';
  if (roots.length === uniquePaths.length) return 'directories';
  return 'mixed';
}

export async function discoverProjectFiles(baseDir, maxFiles) {
  const selected = [];
  for (const name of KEY_FILES) {
    const candidate = path.join(baseDir, name);
    if (existsSync(candidate)) {
      selected.push(candidate);
      if (selected.length >= maxFiles) return selected;
    }
  }
  const found = await collectFilesFromDir(baseDir, maxFiles);
  for (const file of found) {
    if (selected.length >= maxFiles) break;
    if (!selected.includes(file)) selected.push(file);
  }
  return selected;
}

export async function buildContextFromPaths({ paths = [], baseDir, options = {} }) {
  const startedAt = Date.now();
  const unique = [];
  const seen = new Set();
  for (const entry of paths) {
    const normalized = normalizePath(entry);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    unique.push(normalized);
  }

  const maxFiles = Math.max(1, Number(options.contextMaxFiles ?? DEFAULT_MAX_FILES));
  const contextLines = Math.max(5, Number(options.contextLines ?? DEFAULT_CONTEXT_LINES));
  const maxBytes = Math.max(1, Number(options.contextMaxBytes ?? options.maxFileBytes ?? DEFAULT_MAX_BYTES));
  const fileContexts = [];
  const roots = [];

  try {
    for (const input of unique) {
      const resolved = path.isAbsolute(input) ? input : path.resolve(baseDir, input);
      if (!existsSync(resolved)) {
        fileContexts.push({
          file: input,
          missing: true,
        });
        continue;
      }

      const stats = await stat(resolved);
      if (stats.isDirectory()) {
        roots.push(resolved);
        const files = await collectFilesFromDir(resolved, Math.max(1, maxFiles - fileContexts.length));
        for (const file of files) {
          if (fileContexts.length >= maxFiles) break;
          try {
            const context = await readFileContext(file, options);
            fileContexts.push({ file, context, sizeBytes: Number(context.sizeBytes) || 0 });
          } catch {
            continue;
          }
        }
      } else {
        try {
          const context = await readFileContext(resolved, options);
          fileContexts.push({ file: resolved, context, sizeBytes: Number(context.sizeBytes) || 0 });
        } catch {
          continue;
        }
      }

      if (fileContexts.length >= maxFiles) break;
    }

    const contextRows = [];
    contextRows.push(`Context roots: ${roots.length ? roots.join(', ') : '(none)'}`);
    contextRows.push(`Files included: ${fileContexts.length}`);

    if (!fileContexts.length) {
      contextRows.push('No readable files found for context.');
    }

    for (const entry of fileContexts) {
      if (entry.missing) {
        contextRows.push(`\nFILE: ${entry.file}`);
        contextRows.push('STATUS: missing (file not found)');
        continue;
      }
      const range = entry.context.mode === 'full'
        ? `lines 1-${entry.context.totalLines}`
        : `lines ${entry.context.startLine}-${entry.context.endLine} of ${entry.context.totalLines}`;
      contextRows.push(`\nFILE: ${entry.file}`);
      contextRows.push(`RANGE: ${range}`);
      contextRows.push('CONTENT:');
      contextRows.push(entry.context.content);
    }

    const detectionText = fileContexts
      .map((item) => item.context?.content)
      .filter(Boolean)
      .join('\n');

    const output = {
      contextText: contextRows.join('\n'),
      detectionText,
      files: fileContexts.map((item) => item.file),
      totalBytes: fileContexts
        .filter((item) => !item.missing)
        .reduce((acc, item) => acc + (Number(item.sizeBytes) || 0), 0),
    };

    if (options.record !== false) {
      const missing = fileContexts.filter((item) => item.missing).length;
      const nonMissing = fileContexts.filter((item) => !item.missing);
      const totalBytes = nonMissing.reduce((acc, item) => acc + (Number(item.sizeBytes) || 0), 0);
      const fullFiles = nonMissing.filter((item) => item.context?.mode === 'full').length;
      const snippetFiles = nonMissing.filter((item) => item.context?.mode === 'snippet').length;
      const truncatedFiles = nonMissing.filter((item) => item.context?.truncated === true).length;
      const strategy = inferStrategy(unique, roots);
      recordContextEvent({
        command: options.contextCommand || options.command || 'analyze',
        mode: options.contextMode || options.mode || 'analyze',
        source: options.contextSource || options.source || 'cli-node',
        strategy,
        pathCount: unique.length,
        roots: roots.length,
        filesIncluded: nonMissing.length,
        missing,
        totalBytes,
        avgBytesPerFile: nonMissing.length ? totalBytes / nonMissing.length : 0,
        fullFiles,
        snippetFiles,
        truncatedFiles,
        contextChars: output.contextText.length,
        detectionChars: output.detectionText.length,
        maxFiles,
        contextLines,
        maxBytes,
        success: true,
        durationMs: Date.now() - startedAt,
      });
    }

    return output;
  } catch (error) {
    if (options.record !== false) {
      recordContextEvent({
        command: options.contextCommand || options.command || 'analyze',
        mode: options.contextMode || options.mode || 'analyze',
        source: options.contextSource || options.source || 'cli-node',
        strategy: inferStrategy(unique, roots),
        pathCount: unique.length,
        roots: roots.length,
        maxFiles,
        contextLines,
        maxBytes,
        success: false,
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      });
    }
    throw error;
  }
}
