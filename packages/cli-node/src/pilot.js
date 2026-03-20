import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extractErrorBlocks } from './batch.js';
import { extractLocation } from './ci.js';

const MAX_EVENTS_DEFAULT = 500;

function getRuntimeStorePath(workspaceRoot = process.cwd()) {
  const root = path.resolve(workspaceRoot || process.cwd());
  return path.join(root, '.errpilot', 'runtime-store.json');
}

function normalizeEvents(events, maxEvents = MAX_EVENTS_DEFAULT) {
  return Array.isArray(events) ? events.slice(-Math.max(1, maxEvents)) : [];
}

function getWorkspaceData(workspaceRoot = process.cwd()) {
  const file = getRuntimeStorePath(workspaceRoot);
  let data = null;
  if (existsSync(file)) {
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      data = null;
    }
  }
  return {
    pilot: {
      running: false,
      pid: null,
      startedAt: null,
      updatedAt: null,
      sources: [],
      mode: 'manual',
      ...(data?.pilot || {}),
    },
    events: normalizeEvents(data?.events, MAX_EVENTS_DEFAULT),
    clusters: data?.clusters || {},
  };
}

function setWorkspaceData(workspaceRoot, data) {
  const file = getRuntimeStorePath(workspaceRoot);
  const dir = path.dirname(file);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

export function getPilotState({ workspaceRoot = process.cwd() } = {}) {
  return getWorkspaceData(workspaceRoot).pilot;
}

export function setPilotState(patch, { workspaceRoot = process.cwd() } = {}) {
  const data = getWorkspaceData(workspaceRoot);
  data.pilot = {
    ...data.pilot,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  setWorkspaceData(workspaceRoot, data);
  return data.pilot;
}

export function classifyRuntimeSeverity(text = '') {
  const critical = /(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\d{4}-\d+|SQL injection|remote code execution)/i;
  const error = /(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)/i;
  if (critical.test(text)) return 'critical';
  if (error.test(text)) return 'error';
  return 'warning';
}

function normalizeFingerprintInput(text = '') {
  return text
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/[a-f0-9]{8,}/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildRuntimeFingerprint(text = '') {
  const normalized = normalizeFingerprintInput(text)
    .split('\n')
    .slice(0, 6)
    .join('\n');
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildSemanticClusterKey(text = '') {
  const base = String(text || '').trim();
  if (!base) return 'sem_unknown';
  const normalized = base
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/\s+/g, ' ')
    .slice(0, 220);
  return `sem_${buildRuntimeFingerprint(normalized).slice(3)}`;
}

export function inferRuntimeInsight(text = '') {
  const rules = [
    {
      pattern: /(undefined is not a function|cannot read (properties|property) of undefined|none type|attributeerror: 'nonetype')/i,
      rootCause: 'A nullable object is used without a guard or contract check.',
      suggestion: 'Add a null/type guard before the call path and validate upstream payload shape.',
    },
    {
      pattern: /(connection refused|timeout|timed out|econnreset|503|502|gateway timeout)/i,
      rootCause: 'A downstream service is unavailable or saturated.',
      suggestion: 'Add retry with bounded backoff, timeout budgets, and fallback behavior around this dependency.',
    },
    {
      pattern: /(permission denied|eacces|unauthorized|forbidden|401|403)/i,
      rootCause: 'Missing or invalid credentials/permissions for the requested operation.',
      suggestion: 'Verify token/secret scope and ensure runtime identity has required permissions.',
    },
    {
      pattern: /(out of memory|oom|heap out of memory|memoryerror)/i,
      rootCause: 'Memory pressure exceeded process or container limits.',
      suggestion: 'Profile hot allocations, bound in-memory buffers, and raise memory limits only after code-level controls.',
    },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(text)) {
      return { rootCause: rule.rootCause, suggestion: rule.suggestion };
    }
  }

  return {
    rootCause: 'Failure pattern is not yet classified by heuristic signatures.',
    suggestion: 'Capture a fuller trace and run `errpilot explain last-error` with provider-backed analysis for deeper triage.',
  };
}

function buildEvent(block, source = 'stdin') {
  const now = new Date().toISOString();
  const message = String(block || '').split('\n')[0]?.slice(0, 240) || 'Runtime error';
  const severity = classifyRuntimeSeverity(block);
  const fingerprint = buildRuntimeFingerprint(block);
  const location = extractLocation(block);
  const insight = inferRuntimeInsight(block);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: now,
    source,
    severity,
    message,
    block,
    fingerprint,
    location,
    rootCause: insight.rootCause,
    suggestion: insight.suggestion,
  };
}

export function analyzeRuntimeText(text, { source = 'stdin', maxBlocks = 25 } = {}) {
  const blocks = extractErrorBlocks(text || '', { maxBlocks });
  return blocks.map((block) => buildEvent(block, source));
}

export function ingestRuntimeText(text, { source = 'stdin', workspaceRoot = process.cwd(), maxBlocks = 25, maxEvents = MAX_EVENTS_DEFAULT } = {}) {
  const events = analyzeRuntimeText(text, { source, maxBlocks });
  return ingestRuntimeEvents(events, { workspaceRoot, maxEvents });
}

export function ingestRuntimeEvents(events, { workspaceRoot = process.cwd(), maxEvents = MAX_EVENTS_DEFAULT, groupingMode = 'signature' } = {}) {
  if (!Array.isArray(events) || events.length === 0) {
    return { ingested: 0, events: [], clusters: getWorkspaceData(workspaceRoot).clusters };
  }

  if (events.length === 0) {
    return { ingested: 0, events: [], clusters: getWorkspaceData(workspaceRoot).clusters };
  }

  const data = getWorkspaceData(workspaceRoot);
  data.events = normalizeEvents([...(data.events || []), ...events], maxEvents);
  data.clusters = data.clusters || {};

  for (const event of events) {
    const semanticText = event.rootCause || event.message || event.block || '';
    const clusterId = groupingMode === 'semantic'
      ? buildSemanticClusterKey(semanticText)
      : event.fingerprint;
    const cluster = data.clusters[clusterId] || {
      fingerprint: event.fingerprint,
      clusterId,
      groupingMode,
      count: 0,
      firstSeen: event.ts,
      lastSeen: event.ts,
      severity: event.severity,
      message: event.message,
      location: event.location,
      rootCause: event.rootCause,
      suggestion: event.suggestion,
      sources: {},
    };

    cluster.count += 1;
    cluster.lastSeen = event.ts;
    cluster.severity = event.severity;
    cluster.message = event.message;
    cluster.location = event.location;
    cluster.rootCause = event.rootCause;
    cluster.suggestion = event.suggestion;
    const srcKey = event.source || 'unknown';
    cluster.sources[srcKey] = (cluster.sources[srcKey] || 0) + 1;
    data.clusters[clusterId] = cluster;
  }

  data.pilot = {
    ...data.pilot,
    updatedAt: new Date().toISOString(),
  };

  setWorkspaceData(workspaceRoot, data);
  return { ingested: events.length, events, clusters: data.clusters };
}

export function getRuntimeEvents({ workspaceRoot = process.cwd(), limit = 20, severity } = {}) {
  const events = getWorkspaceData(workspaceRoot).events || [];
  const filtered = severity ? events.filter((event) => event.severity === severity) : events;
  return filtered.slice(-Math.max(1, limit)).reverse();
}

export function getLastRuntimeEvent({ workspaceRoot = process.cwd() } = {}) {
  const events = getWorkspaceData(workspaceRoot).events || [];
  return events.length ? events[events.length - 1] : null;
}

export function getRuntimeClusterStats({ workspaceRoot = process.cwd(), limit = 10 } = {}) {
  const clusters = Object.values(getWorkspaceData(workspaceRoot).clusters || {});
  const sorted = clusters.sort((a, b) => b.count - a.count || String(b.lastSeen).localeCompare(String(a.lastSeen)));
  return sorted.slice(0, Math.max(1, limit));
}

export function getKnownFingerprintSet({ workspaceRoot = process.cwd() } = {}) {
  return new Set(Object.keys(getWorkspaceData(workspaceRoot).clusters || {}));
}

export function clearRuntimeWorkspace({ workspaceRoot = process.cwd() } = {}) {
  setWorkspaceData(workspaceRoot, {
    pilot: {
      running: false,
      pid: null,
      startedAt: null,
      updatedAt: new Date().toISOString(),
      sources: [],
      mode: 'manual',
    },
    events: [],
    clusters: {},
  });
}

export function readSourceInput(source) {
  if (!source || source === '-') return '';
  if (!existsSync(source)) return '';
  try {
    return readFileSync(source, 'utf8');
  } catch {
    return '';
  }
}
