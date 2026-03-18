/**
 * Context builder for analyze/run modes.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import path from 'node:path';

const DEFAULT_MAX_FILES = 4;
const DEFAULT_MAX_BYTES = 200000;
const DEFAULT_CONTEXT_LINES = 80;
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
    const content = await readFile(resolvedPath, 'utf8');
    const lines = content.split('\n');
    return {
      mode: 'full',
      startLine: 1,
      endLine: lines.length,
      content: formatNumberedLines(lines, 1),
      totalLines: lines.length,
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
  };
}

async function readSnippetFromStream(resolvedPath, maxLines, maxBytes) {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(resolvedPath, { encoding: 'utf8' });
    let buffer = '';
    let lines = [];
    let bytes = 0;
    let truncated = false;
    let totalLines = 0;

    stream.on('data', (chunk) => {
      bytes += Buffer.byteLength(chunk, 'utf8');
      buffer += chunk;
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

    stream.on('error', (err) => reject(err));
    stream.on('close', () => {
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
  return input.replace(/\\/g, '/').trim();
}

export async function buildContextFromPaths({ paths = [], baseDir, options = {} }) {
  const unique = [];
  const seen = new Set();
  for (const entry of paths) {
    const normalized = normalizePath(entry);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    unique.push(normalized);
  }

  const maxFiles = Math.max(1, Number(options.contextMaxFiles ?? DEFAULT_MAX_FILES));
  const fileContexts = [];
  const roots = [];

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
        fileContexts.push({ file, context: await readFileContext(file, options) });
      }
    } else {
      fileContexts.push({ file: resolved, context: await readFileContext(resolved, options) });
    }

    if (fileContexts.length >= maxFiles) break;
  }

  const contextLines = [];
  contextLines.push(`Context roots: ${roots.length ? roots.join(', ') : '(none)'}`);
  contextLines.push(`Files included: ${fileContexts.length}`);

  if (!fileContexts.length) {
    contextLines.push('No readable files found for context.');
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
    contextLines.push(`\nFILE: ${entry.file}`);
    contextLines.push(`RANGE: ${range}`);
    contextLines.push('CONTENT:');
    contextLines.push(entry.context.content);
  }

  const detectionText = fileContexts
    .map(f => f.context?.content)
    .filter(Boolean)
    .join('\n');

  return {
    contextText: contextLines.join('\n'),
    detectionText,
    files: fileContexts.map(f => f.file),
  };
}
