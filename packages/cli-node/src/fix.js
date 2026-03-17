/**
 * Fix mode helpers.
 */

import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extractErrorBlocks } from './batch.js';

const FILE_REF_PATTERNS = [
  // Python: File "app.py", line 42
  { regex: /File "(.+?)", line (\d+)/g, fileIndex: 1, lineIndex: 2 },
  // JS/TS: at foo (path/file.js:12:34)
  { regex: /\((.+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)\)/g, fileIndex: 1, lineIndex: 2, colIndex: 3 },
  // JS/TS: path/file.js:12:34
  { regex: /(^|\s)([^\s]+?\.(?:js|ts|jsx|tsx|mjs|cjs)):(\d+):(\d+)/g, fileIndex: 2, lineIndex: 3, colIndex: 4 },
  // Go: path/file.go:12
  { regex: /(^|\s)([^\s]+?\.go):(\d+)/g, fileIndex: 2, lineIndex: 3 },
  // Rust: --> src/main.rs:12:8
  { regex: /--> (.+?):(\d+):(\d+)/g, fileIndex: 1, lineIndex: 2, colIndex: 3 },
  // Java: (Foo.java:123)
  { regex: /\(([^()]+?\.java):(\d+)\)/g, fileIndex: 1, lineIndex: 2 },
  // C/C++: file.c:123
  { regex: /(^|\s)([^\s]+?\.(?:c|cc|cpp|cxx|h|hpp|hh)):(\d+)/g, fileIndex: 2, lineIndex: 3 },
];

function normalizePath(raw) {
  if (!raw) return raw;
  return raw.replace(/[\s),;]+$/g, '');
}

function resolvePath(file, baseDir) {
  if (!file) return null;
  if (path.isAbsolute(file)) return file;
  return path.join(baseDir, file);
}

function dedupeFileRefs(refs) {
  const seen = new Set();
  const out = [];
  for (const ref of refs) {
    const key = `${ref.file}:${ref.line || ''}:${ref.col || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

export function extractFileReferences(text) {
  const refs = [];
  for (const pattern of FILE_REF_PATTERNS) {
    const matches = text.matchAll(pattern.regex);
    for (const match of matches) {
      const rawFile = normalizePath(match[pattern.fileIndex]);
      const line = pattern.lineIndex ? Number(match[pattern.lineIndex]) : undefined;
      const col = pattern.colIndex ? Number(match[pattern.colIndex]) : undefined;
      if (!rawFile) continue;
      refs.push({
        file: rawFile,
        line: Number.isFinite(line) ? line : undefined,
        col: Number.isFinite(col) ? col : undefined,
      });
    }
  }
  return dedupeFileRefs(refs);
}

function formatNumberedLines(lines, startLine) {
  const width = String(startLine + lines.length - 1).length;
  return lines
    .map((line, i) => `${String(startLine + i).padStart(width, ' ')} | ${line}`)
    .join('\n');
}

async function readFileContext(resolvedPath, line, options) {
  const stats = await stat(resolvedPath);
  const maxBytes = options.maxFileBytes ?? 200000;
  const forceFull = options.fullFile === true;
  const forceSnippet = options.snippet === true;
  const includeFull = forceFull || (!forceSnippet && stats.size <= maxBytes);

  const content = await readFile(resolvedPath, 'utf8');
  const lines = content.split('\n');

  if (includeFull) {
    return {
      mode: 'full',
      startLine: 1,
      endLine: lines.length,
      content: formatNumberedLines(lines, 1),
      totalLines: lines.length,
    };
  }

  const contextLines = Math.max(5, Number(options.contextLines ?? 80));
  const center = Number.isFinite(line) ? line : Math.min(lines.length, contextLines);
  const start = Math.max(1, center - contextLines);
  const end = Math.min(lines.length, center + contextLines);
  const slice = lines.slice(start - 1, end);

  return {
    mode: 'snippet',
    startLine: start,
    endLine: end,
    content: formatNumberedLines(slice, start),
    totalLines: lines.length,
  };
}

export async function buildFixContext({
  logText,
  baseDir,
  options = {},
}) {
  const maxBlocks = Number(options.maxBlocks ?? 20);
  const maxLinesPerBlock = Number(options.maxLinesPerBlock ?? 120);
  const blocks = extractErrorBlocks(logText, { maxBlocks, maxLinesPerBlock });
  const blockIndex = Math.max(0, Number(options.block ?? 0));
  const errorBlock = blocks[blockIndex] || logText.trim();

  const refs = extractFileReferences(errorBlock);
  const includes = Array.isArray(options.include) ? options.include : (options.include ? [options.include] : []);
  const allFiles = [
    ...refs.map(r => r.file),
    ...includes,
  ];

  const seen = new Set();
  const files = [];
  for (const file of allFiles) {
    if (!file) continue;
    const normalized = normalizePath(file);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    files.push(normalized);
  }

  const maxFiles = Math.max(1, Number(options.maxFiles ?? 4));
  const selected = files.slice(0, maxFiles);
  const fileContexts = [];

  for (const file of selected) {
    const resolved = resolvePath(file, baseDir);
    if (!resolved || !existsSync(resolved)) {
      fileContexts.push({
        file,
        resolved,
        missing: true,
      });
      continue;
    }

    const ref = refs.find(r => r.file === file) || {};
    const context = await readFileContext(resolved, ref.line, options);
    fileContexts.push({
      file,
      resolved,
      missing: false,
      line: ref.line,
      col: ref.col,
      context,
    });
  }

  const contextLines = [];
  contextLines.push(`Working directory: ${baseDir}`);
  contextLines.push(`Selected error block: ${blockIndex + 1} of ${blocks.length || 1}`);

  if (fileContexts.length === 0) {
    contextLines.push('No file references detected.');
  }

  for (const entry of fileContexts) {
    if (entry.missing) {
      contextLines.push(`\nFILE: ${entry.file}`);
      contextLines.push('STATUS: missing (file not found)');
      continue;
    }

    const range = entry.context.mode === 'full'
      ? `lines 1-${entry.context.totalLines}`
      : `lines ${entry.context.startLine}-${entry.context.endLine} of ${entry.context.totalLines}`;
    const hint = entry.line ? ` (error line: ${entry.line}${entry.col ? `:${entry.col}` : ''})` : '';
    contextLines.push(`\nFILE: ${entry.file}${hint}`);
    contextLines.push(`RANGE: ${range}`);
    contextLines.push('CONTENT:');
    contextLines.push(entry.context.content);
  }

  return {
    errorBlock,
    fileContexts,
    contextText: contextLines.join('\n'),
  };
}
