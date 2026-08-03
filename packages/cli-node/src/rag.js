import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig } from './config.js';

const INDEX_DIR = '.errpilot';
const INDEX_FILE = 'rag-index.json';
const DEFAULT_INCLUDE_PATHS = ['docs', 'README.md', 'runbooks'];
const DEFAULT_MAX_FILES = 500;
const DEFAULT_TOP_K = 4;
const DEFAULT_MAX_CHARS = 3500;

const DEFAULT_EXTENSIONS = new Set([
  '.md', '.txt', '.rst', '.adoc',
  '.js', '.ts', '.tsx', '.jsx',
  '.py', '.go', '.rs', '.java', '.kt', '.swift', '.php', '.rb',
  '.c', '.h', '.cpp', '.hpp', '.json', '.yaml', '.yml', '.toml', '.ini',
]);

const BUILTIN_RAG_CORPUS = [
  {
    id: 'builtin-dev-debug-loop',
    title: 'Dev Debug Loop',
    environment: 'dev',
    modes: ['analyze', 'fix'],
    text: [
      'Reproduce failure deterministically before broad code changes.',
      'Start with parser and compiler diagnostics, then lint and type checks.',
      'Prefer smallest failing test reproduction and narrowest patch.',
      'Validate with targeted tests first, then full project checks.',
    ].join('\n'),
  },
  {
    id: 'builtin-dev-quality-gates',
    title: 'Dev Quality Gates',
    environment: 'dev',
    modes: ['analyze', 'fix'],
    text: [
      'Syntax and parser checks should be first gate for fast feedback.',
      'Ruff, flake8, eslint, and tsc are preferred over custom validators.',
      'Keep patches formatter-compatible and linter-clean.',
      'When dependency failures occur, lockfile consistency is mandatory.',
    ].join('\n'),
  },
  {
    id: 'builtin-prod-incident-response',
    title: 'Prod Incident Response',
    environment: 'prod',
    modes: ['analyze', 'fix'],
    text: [
      'State severity, customer impact, and blast radius before patch details.',
      'Containment first: flags, rollback, throttling, circuit breakers.',
      'Use reversible minimal fixes during active incident windows.',
      'Capture post-incident actions and detection improvements.',
    ].join('\n'),
  },
  {
    id: 'builtin-prod-rollout-policy',
    title: 'Prod Rollout Policy',
    environment: 'prod',
    modes: ['fix'],
    text: [
      'Roll out with canary or staged deployment before full traffic.',
      'Define rollback triggers for error rate, latency, and saturation.',
      'Prefer scoped, low-diff patches that can be reverted quickly.',
      'Document verification commands and on-call ownership.',
    ].join('\n'),
  },
];

let builtinIndexCache = null;

function normalizeEnvironment(environment) {
  if (environment === 'auto' || environment === 'dev' || environment === 'prod') return environment;
  return 'auto';
}

function tokenize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 6000);
}

function fileToChunks(filePath, content, maxChunkChars = 1200, meta = {}) {
  const lines = String(content || '').split('\n');
  const chunks = [];
  let buffer = [];
  let startLine = 1;

  for (let i = 0; i < lines.length; i += 1) {
    buffer.push(lines[i]);
    const joined = buffer.join('\n');
    if (joined.length >= maxChunkChars || i === lines.length - 1) {
      chunks.push({
        filePath,
        startLine,
        endLine: i + 1,
        text: joined,
        meta,
      });
      buffer = [];
      startLine = i + 2;
    }
  }
  return chunks;
}

export function walkFiles(rootPath, { includePaths = [], maxFiles = DEFAULT_MAX_FILES } = {}) {
  const queue = [];
  const roots = includePaths.length > 0
    ? includePaths.map((item) => (path.isAbsolute(item) ? item : path.join(rootPath, item)))
    : [rootPath];

  for (const root of roots) {
    if (existsSync(root)) queue.push(root);
  }

  const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build']);
  const files = [];
  // Symlinked directories can form cycles (docs/link -> ..); track visited
  // real paths so the walk terminates on hostile or accidental layouts.
  const visited = new Set();
  let head = 0;
  while (head < queue.length && files.length < maxFiles) {
    const current = queue[head++];
    let stats;
    try {
      stats = statSync(current);
    } catch {
      continue;
    }

    if (stats.isDirectory()) {
      const real = (() => {
        try {
          return realpathSync(current);
        } catch {
          return current;
        }
      })();
      if (visited.has(real)) {
        continue;
      }
      visited.add(real);
      const base = path.basename(current);
      if (SKIP_DIRS.has(base) || base.startsWith('.venv')) {
        continue;
      }
      let entries = [];
      try {
        entries = readdirSync(current);
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        queue.push(path.join(current, entry));
      }
      continue;
    }

    const ext = path.extname(current).toLowerCase();
    if (!DEFAULT_EXTENSIONS.has(ext)) continue;
    if (stats.size > 300_000) continue;
    files.push(current);
  }

  return files;
}

function buildIndexFromChunks({ rootDir, chunks, version = 2 }) {
  const documentFreq = new Map();
  const normalizedChunks = [];

  for (const chunk of chunks) {
    const terms = tokenize(chunk.text);
    const termCounts = {};
    for (const term of terms) {
      termCounts[term] = (termCounts[term] || 0) + 1;
    }
    const unique = new Set(Object.keys(termCounts));
    for (const term of unique) {
      documentFreq.set(term, (documentFreq.get(term) || 0) + 1);
    }
    normalizedChunks.push({
      ...chunk,
      terms: termCounts,
      len: terms.length || 1,
    });
  }

  return {
    version,
    generatedAt: new Date().toISOString(),
    rootDir,
    filesIndexed: new Set(normalizedChunks.map((chunk) => chunk.filePath)).size,
    chunksIndexed: normalizedChunks.length,
    documentFreq: Object.fromEntries(documentFreq.entries()),
    chunks: normalizedChunks,
  };
}

function buildIndexFromFiles({ rootDir = process.cwd(), includePaths = DEFAULT_INCLUDE_PATHS, maxFiles = DEFAULT_MAX_FILES } = {}) {
  const files = walkFiles(rootDir, { includePaths, maxFiles });
  const chunks = [];

  for (const absFile of files) {
    let content = '';
    try {
      content = readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }
    const rel = path.relative(rootDir, absFile) || absFile;
    chunks.push(...fileToChunks(rel, content));
  }

  const index = buildIndexFromChunks({ rootDir, chunks, version: 2 });
  index.filesIndexed = files.length;
  return { files, index };
}

function ensureBuiltinIndex() {
  if (builtinIndexCache) return builtinIndexCache;
  const chunks = [];
  for (const entry of BUILTIN_RAG_CORPUS) {
    chunks.push(...fileToChunks(
      `builtin/${entry.id}.md`,
      entry.text,
      900,
      { environment: entry.environment, modes: entry.modes, title: entry.title, builtin: true },
    ));
  }
  builtinIndexCache = buildIndexFromChunks({ rootDir: 'errpilot://builtin/rag', chunks, version: 1 });
  return builtinIndexCache;
}

function resolveIndexPath(rootDir) {
  return path.join(rootDir, INDEX_DIR, INDEX_FILE);
}

function loadIndexByPath(indexPath) {
  if (!existsSync(indexPath)) return null;
  try {
    return JSON.parse(readFileSync(indexPath, 'utf8'));
  } catch {
    return null;
  }
}

function scoreHitsFromIndex(query, index, { topK = DEFAULT_TOP_K, source = null } = {}) {
  const qTerms = tokenize(query);
  if (!qTerms.length) return [];

  const docCount = Number(index?.chunksIndexed || 1);
  const hits = [];

  for (const chunk of index?.chunks || []) {
    let score = 0;
    for (const term of qTerms) {
      const tf = (chunk.terms && chunk.terms[term]) || 0;
      if (!tf) continue;
      const df = Number(index.documentFreq?.[term] || 0);
      const idf = Math.log((docCount + 1) / (1 + df)) + 1;
      score += (tf / (chunk.len || 1)) * idf;
    }
    if (score > 0) {
      hits.push({
        score,
        filePath: chunk.filePath,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        text: chunk.text,
        meta: chunk.meta || {},
        sourceId: source?.id || 'workspace-index',
        sourcePlatform: source?.platform || 'workspace',
        sourcePath: source?.path || '',
        sourceKind: source?.kind || 'index',
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, Math.max(1, topK)).map((hit) => ({
    ...hit,
    score: Number(hit.score.toFixed(4)),
  }));
}

function parseRagJsonConfig(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    const payload = JSON.parse(readFileSync(filePath, 'utf8'));
    if (!payload || typeof payload !== 'object') return null;
    const indexPath = typeof payload.indexPath === 'string' && payload.indexPath.trim()
      ? payload.indexPath.trim()
      : null;
    const paths = Array.isArray(payload.paths)
      ? payload.paths.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
      : [];
    return {
      indexPath,
      paths,
    };
  } catch {
    return null;
  }
}

function buildSourceDefinitions({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('ragCustomPaths')) ? getConfig('ragCustomPaths') : [];
  const argCustom = Array.isArray(customPaths) ? customPaths : [];

  return [
    { id: 'errpilot-builtin-rag', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/rag' },
    { id: 'workspace-index', platform: 'workspace', kind: 'index', path: resolveIndexPath(rootDir) },
    { id: 'codex-workspace-rag', platform: 'codex', kind: 'index', path: path.join(rootDir, '.codex', 'rag-index.json') },
    { id: 'claude-workspace-rag', platform: 'claude', kind: 'index', path: path.join(rootDir, '.claude', 'rag-index.json') },
    { id: 'vscode-workspace-rag', platform: 'vscode', kind: 'json', path: path.join(rootDir, '.vscode', 'rag.json') },
    ...configuredCustom.map((item, idx) => ({ id: `custom-rag-${idx + 1}`, platform: 'custom', kind: 'indexOrDir', path: String(item) })),
    ...argCustom.map((item, idx) => ({ id: `arg-custom-rag-${idx + 1}`, platform: 'custom', kind: 'indexOrDir', path: String(item) })),
    { id: 'codex-global-rag', platform: 'codex', kind: 'index', path: path.join(home, '.codex', 'rag-index.json') },
    { id: 'claude-global-rag', platform: 'claude', kind: 'index', path: path.join(home, '.claude', 'rag-index.json') },
  ];
}

function resolveIndexOrDirSource(source, rootDir) {
  if (source.kind !== 'indexOrDir') return source;
  const raw = source.path;
  const target = path.isAbsolute(raw) ? raw : path.join(rootDir, raw);
  try {
    const stats = statSync(target);
    if (stats.isDirectory()) {
      return {
        ...source,
        kind: 'index',
        path: path.join(target, INDEX_FILE),
      };
    }
  } catch {
    // keep resolved path
  }
  return {
    ...source,
    kind: 'index',
    path: target,
  };
}

function applyEnvironmentBoost(hit, { mode, environment }) {
  let boosted = Number(hit.score || 0);
  const hitEnvironment = hit.meta?.environment;
  const hitModes = Array.isArray(hit.meta?.modes) ? hit.meta.modes : [];

  if (hitEnvironment && hitEnvironment !== 'auto') {
    boosted *= hitEnvironment === environment ? 1.25 : 0.85;
  }
  if (hitModes.length) {
    boosted *= hitModes.includes(mode) ? 1.1 : 0.9;
  }

  return Number(boosted.toFixed(4));
}

function dedupeHits(hits) {
  const seen = new Set();
  const out = [];
  for (const hit of hits) {
    const key = `${hit.sourceId}:${hit.filePath}:${hit.startLine}:${hit.endLine}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit);
  }
  return out;
}

function inferFromRuntimeSignals(query = '') {
  const text = String(query || '').toLowerCase();
  const prodPattern = /(production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget)/;
  if (prodPattern.test(text)) {
    return { environment: 'prod', reason: 'runtime-signals' };
  }

  const prodEnv = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ].filter(Boolean).map((item) => String(item).toLowerCase());

  if (prodEnv.some((item) => item === 'production' || item === 'prod')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }

  return { environment: 'dev', reason: 'default-dev' };
}

export function inferRagEnvironment({ requestedEnvironment = 'auto', query = '' } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const inferred = inferFromRuntimeSignals(query);
  return { requested: 'auto', resolved: inferred.environment, reason: inferred.reason };
}

export function buildRagIndex({ rootDir = process.cwd(), includePaths, maxFiles = DEFAULT_MAX_FILES } = {}) {
  const paths = includePaths && includePaths.length > 0
    ? includePaths
    : (Array.isArray(getConfig('ragPaths')) && getConfig('ragPaths').length > 0
      ? getConfig('ragPaths')
      : DEFAULT_INCLUDE_PATHS);
  const { index } = buildIndexFromFiles({ rootDir, includePaths: paths, maxFiles });
  const outDir = path.join(rootDir, INDEX_DIR);
  mkdirSync(outDir, { recursive: true });
  const outPath = resolveIndexPath(rootDir);
  writeFileSync(outPath, JSON.stringify(index), 'utf8');
  return { outPath, index };
}

export function loadRagIndex({ rootDir = process.cwd() } = {}) {
  return loadIndexByPath(resolveIndexPath(rootDir));
}

export function queryRagIndex(query, { rootDir = process.cwd(), topK = DEFAULT_TOP_K, indexPath } = {}) {
  const resolvedPath = indexPath || resolveIndexPath(rootDir);
  const index = loadIndexByPath(resolvedPath);
  if (!index) return { hits: [], index: null, reason: 'index_not_found' };

  const hits = scoreHitsFromIndex(query, index, {
    topK,
    source: {
      id: indexPath ? 'explicit-index' : 'workspace-index',
      platform: indexPath ? 'custom' : 'workspace',
      path: resolvedPath,
      kind: 'index',
    },
  });

  return { hits, index, reason: hits.length ? 'ok' : 'no_hits' };
}

function querySource(source, query, { rootDir, topK, maxFiles, autoBuild }) {
  if (source.kind === 'builtin') {
    const index = ensureBuiltinIndex();
    return scoreHitsFromIndex(query, index, { topK, source });
  }

  if (source.kind === 'index') {
    let index = loadIndexByPath(source.path);
    if (!index && source.id === 'workspace-index' && autoBuild) {
      try {
        const includePaths = Array.isArray(getConfig('ragPaths')) && getConfig('ragPaths').length
          ? getConfig('ragPaths')
          : DEFAULT_INCLUDE_PATHS;
        buildRagIndex({ rootDir, includePaths, maxFiles });
        index = loadIndexByPath(source.path);
      } catch {
        index = null;
      }
    }
    if (!index) return [];
    return scoreHitsFromIndex(query, index, { topK, source });
  }

  if (source.kind === 'json') {
    const cfg = parseRagJsonConfig(source.path);
    if (!cfg) return [];

    if (cfg.indexPath) {
      const indexPath = path.isAbsolute(cfg.indexPath)
        ? cfg.indexPath
        : path.resolve(path.dirname(source.path), cfg.indexPath);
      const index = loadIndexByPath(indexPath);
      if (index) {
        return scoreHitsFromIndex(query, index, {
          topK,
          source: {
            ...source,
            kind: 'index',
            path: indexPath,
          },
        });
      }
    }

    if (cfg.paths.length) {
      const { index } = buildIndexFromFiles({
        rootDir,
        includePaths: cfg.paths,
        maxFiles,
      });
      return scoreHitsFromIndex(query, index, {
        topK,
        source: {
          ...source,
          kind: 'ephemeral',
          path: source.path,
        },
      });
    }

    return [];
  }

  return [];
}

export function detectRagSources({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const base = buildSourceDefinitions({ rootDir, customPaths });
  return base
    .map((rawSource) => resolveIndexOrDirSource(rawSource, rootDir))
    .map((source) => {
      if (source.kind === 'builtin') {
        const index = ensureBuiltinIndex();
        return {
          ...source,
          exists: true,
          filesIndexed: index.filesIndexed,
          chunksIndexed: index.chunksIndexed,
        };
      }

      if (source.kind === 'json') {
        const exists = existsSync(source.path);
        let filesIndexed = 0;
        let chunksIndexed = 0;
        if (exists) {
          const cfg = parseRagJsonConfig(source.path);
          const indexPath = cfg?.indexPath
            ? (path.isAbsolute(cfg.indexPath) ? cfg.indexPath : path.resolve(path.dirname(source.path), cfg.indexPath))
            : null;
          if (indexPath) {
            const index = loadIndexByPath(indexPath);
            if (index) {
              filesIndexed = Number(index.filesIndexed || 0);
              chunksIndexed = Number(index.chunksIndexed || 0);
            }
          }
        }
        return {
          ...source,
          exists,
          filesIndexed,
          chunksIndexed,
        };
      }

      const index = loadIndexByPath(source.path);
      return {
        ...source,
        exists: Boolean(index),
        filesIndexed: Number(index?.filesIndexed || 0),
        chunksIndexed: Number(index?.chunksIndexed || 0),
      };
    });
}

export function buildRagContext(query, {
  rootDir = process.cwd(),
  enabled,
  topK = DEFAULT_TOP_K,
  maxChars,
  mode = 'analyze',
  environment,
  customPaths = [],
  maxFiles = DEFAULT_MAX_FILES,
  autoBuild,
} = {}) {
  const isEnabled = typeof enabled === 'boolean' ? enabled : Boolean(getConfig('ragEnabled'));
  const requestedEnvironmentRaw = environment || getConfig('ragEnvironment');
  const requestedEnvironment = normalizeEnvironment(requestedEnvironmentRaw);

  const inferred = inferRagEnvironment({
    requestedEnvironment: requestedEnvironmentRaw,
    query,
  });
  const resolvedMode = mode === 'fix' ? 'fix' : 'analyze';

  if (!isEnabled) {
    return {
      text: '',
      citations: [],
      reason: 'disabled',
      environment: inferred.resolved,
      requestedEnvironment: inferred.requested,
      environmentReason: inferred.reason,
      mode: resolvedMode,
      sources: [],
    };
  }

  const contextMaxCharsRaw = Number(maxChars ?? getConfig('ragMaxChars') ?? DEFAULT_MAX_CHARS);
  const contextMaxChars = Number.isFinite(contextMaxCharsRaw) && contextMaxCharsRaw > 300
    ? contextMaxCharsRaw
    : DEFAULT_MAX_CHARS;
  const ragTopKRaw = Number(topK ?? getConfig('ragTopK') ?? DEFAULT_TOP_K);
  const ragTopK = Number.isFinite(ragTopKRaw) && ragTopKRaw > 0 ? Math.min(12, ragTopKRaw) : DEFAULT_TOP_K;

  const useAutoBuild = typeof autoBuild === 'boolean' ? autoBuild : (getConfig('ragAutoBuild') !== false);

  const sources = detectRagSources({ rootDir, customPaths });
  const active = sources.filter((source) => source.exists || source.kind === 'builtin');

  const allHits = [];
  for (const source of active) {
    const hits = querySource(source, query, {
      rootDir,
      topK: Math.max(ragTopK, 2),
      maxFiles,
      autoBuild: useAutoBuild,
    });
    for (const hit of hits) {
      allHits.push({
        ...hit,
        score: applyEnvironmentBoost(hit, { mode: resolvedMode, environment: inferred.resolved }),
      });
    }
  }

  const deduped = dedupeHits(allHits).sort((a, b) => b.score - a.score);
  const selected = deduped.slice(0, ragTopK);

  if (!selected.length) {
    return {
      text: '',
      citations: [],
      reason: 'no_hits',
      environment: inferred.resolved,
      requestedEnvironment: inferred.requested,
      environmentReason: inferred.reason,
      mode: resolvedMode,
      sources,
    };
  }

  const lines = [`Codebase context (RAG runtime): mode=${resolvedMode}, environment=${inferred.resolved}`];
  lines.push('Use these citations as grounding signals; keep fixes minimal and verifiable.');

  const citations = [];
  let total = lines.join('\n').length;
  for (const hit of selected) {
    const snippet = String(hit.text || '').trim();
    if (!snippet) continue;
    const ref = `${hit.filePath}:${hit.startLine}`;
    const sourceLabel = `${hit.sourcePlatform}/${hit.sourceId}`;
    const block = `- [${ref}] score=${hit.score} source=${sourceLabel}\n${snippet}`;
    if (total + block.length > contextMaxChars) break;
    lines.push(block);
    total += block.length;
    citations.push({
      filePath: hit.filePath,
      startLine: hit.startLine,
      endLine: hit.endLine,
      score: hit.score,
      sourceId: hit.sourceId,
      sourcePlatform: hit.sourcePlatform,
      excerpt: snippet.slice(0, 300),
    });
  }

  return {
    text: lines.join('\n\n'),
    citations,
    reason: 'ok',
    environment: inferred.resolved,
    requestedEnvironment: inferred.requested,
    environmentReason: inferred.reason,
    mode: resolvedMode,
    sources,
  };
}

export function getRagStats({ rootDir = process.cwd() } = {}) {
  const index = loadRagIndex({ rootDir });
  const sources = detectRagSources({ rootDir });
  if (!index) {
    return {
      indexed: false,
      sources,
    };
  }

  return {
    indexed: true,
    generatedAt: index.generatedAt,
    filesIndexed: index.filesIndexed,
    chunksIndexed: index.chunksIndexed,
    sources,
  };
}
