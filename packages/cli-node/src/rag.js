import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const INDEX_DIR = '.errpilot';
const INDEX_FILE = 'rag-index.json';
const DEFAULT_EXTENSIONS = new Set([
  '.md', '.txt', '.rst', '.adoc', '.js', '.ts', '.tsx', '.jsx', '.py', '.go', '.rs', '.java', '.kt', '.swift', '.php', '.rb', '.c', '.h', '.cpp', '.hpp', '.json', '.yaml', '.yml', '.toml', '.ini',
]);

function tokenize(text = '') {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(0, 6000);
}

function fileToChunks(filePath, content, maxChunkChars = 1200) {
  const lines = content.split('\n');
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
      });
      buffer = [];
      startLine = i + 2;
    }
  }
  return chunks;
}

function walkFiles(rootPath, { includePaths = [], maxFiles = 500 } = {}) {
  const queue = [];
  const roots = includePaths.length > 0
    ? includePaths.map((p) => path.isAbsolute(p) ? p : path.join(rootPath, p))
    : [rootPath];
  for (const root of roots) {
    if (existsSync(root)) queue.push(root);
  }

  const files = [];
  while (queue.length > 0 && files.length < maxFiles) {
    const current = queue.shift();
    let st;
    try {
      st = statSync(current);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      const base = path.basename(current);
      if (base === 'node_modules' || base === '.git' || base === 'dist' || base === 'build' || base.startsWith('.venv')) {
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
    if (st.size > 300_000) continue;
    files.push(current);
  }
  return files;
}

export function buildRagIndex({ rootDir = process.cwd(), includePaths = ['docs', 'README.md', 'runbooks'], maxFiles = 500 } = {}) {
  const files = walkFiles(rootDir, { includePaths, maxFiles });
  const chunks = [];
  const documentFreq = new Map();

  for (const absFile of files) {
    let content = '';
    try {
      content = readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }
    const rel = path.relative(rootDir, absFile) || absFile;
    const fileChunks = fileToChunks(rel, content);
    for (const chunk of fileChunks) {
      const terms = tokenize(chunk.text);
      const termCounts = {};
      for (const term of terms) {
        termCounts[term] = (termCounts[term] || 0) + 1;
      }
      const unique = new Set(Object.keys(termCounts));
      for (const term of unique) {
        documentFreq.set(term, (documentFreq.get(term) || 0) + 1);
      }
      chunks.push({
        ...chunk,
        terms: termCounts,
        len: terms.length || 1,
      });
    }
  }

  const index = {
    version: 1,
    generatedAt: new Date().toISOString(),
    rootDir,
    filesIndexed: files.length,
    chunksIndexed: chunks.length,
    documentFreq: Object.fromEntries(documentFreq.entries()),
    chunks,
  };

  const outDir = path.join(rootDir, INDEX_DIR);
  mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, INDEX_FILE);
  writeFileSync(outPath, JSON.stringify(index), 'utf8');
  return { outPath, index };
}

export function loadRagIndex({ rootDir = process.cwd() } = {}) {
  const indexPath = path.join(rootDir, INDEX_DIR, INDEX_FILE);
  if (!existsSync(indexPath)) return null;
  try {
    return JSON.parse(readFileSync(indexPath, 'utf8'));
  } catch {
    return null;
  }
}

export function queryRagIndex(query, { rootDir = process.cwd(), topK = 4 } = {}) {
  const index = loadRagIndex({ rootDir });
  if (!index) {
    return { hits: [], index: null, reason: 'index_not_found' };
  }
  const qTerms = tokenize(query);
  if (!qTerms.length) {
    return { hits: [], index, reason: 'empty_query' };
  }

  const docCount = Number(index.chunksIndexed || 1);
  const scores = [];

  for (const chunk of index.chunks || []) {
    let score = 0;
    for (const term of qTerms) {
      const tf = (chunk.terms && chunk.terms[term]) || 0;
      if (!tf) continue;
      const df = Number(index.documentFreq?.[term] || 0);
      const idf = Math.log((docCount + 1) / (1 + df)) + 1;
      score += (tf / (chunk.len || 1)) * idf;
    }
    if (score > 0) {
      scores.push({
        score,
        filePath: chunk.filePath,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        text: chunk.text,
      });
    }
  }

  scores.sort((a, b) => b.score - a.score);
  const hits = scores.slice(0, Math.max(1, topK)).map((hit) => ({
    ...hit,
    score: Number(hit.score.toFixed(4)),
  }));
  return { hits, index, reason: hits.length ? 'ok' : 'no_hits' };
}

export function buildRagContext(query, { rootDir = process.cwd(), topK = 4, maxChars = 3500 } = {}) {
  const result = queryRagIndex(query, { rootDir, topK });
  if (!result.hits.length) {
    return { text: '', citations: [], reason: result.reason };
  }
  const citations = [];
  const lines = ['Codebase context (RAG citations):'];
  let total = 0;

  for (const hit of result.hits) {
    const ref = `${hit.filePath}:${hit.startLine}`;
    const snippet = hit.text.trim();
    if (!snippet) continue;
    const block = `- [${ref}] score=${hit.score}\n${snippet}`;
    if (total + block.length > maxChars) break;
    total += block.length;
    lines.push(block);
    citations.push({
      filePath: hit.filePath,
      startLine: hit.startLine,
      endLine: hit.endLine,
      score: hit.score,
      excerpt: snippet.slice(0, 300),
    });
  }

  return {
    text: lines.join('\n\n'),
    citations,
    reason: 'ok',
  };
}

export function getRagStats({ rootDir = process.cwd() } = {}) {
  const index = loadRagIndex({ rootDir });
  if (!index) {
    return { indexed: false };
  }
  return {
    indexed: true,
    generatedAt: index.generatedAt,
    filesIndexed: index.filesIndexed,
    chunksIndexed: index.chunksIndexed,
  };
}
