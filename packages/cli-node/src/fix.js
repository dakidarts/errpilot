/**
 * Fix mode helpers.
 */

import path from 'node:path';
import { existsSync, createReadStream, realpathSync } from 'node:fs';
import { readFile, stat, readdir } from 'node:fs/promises';
import { extractErrorBlocks } from './batch.js';
import { redactText } from './redact.js';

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

const DEFAULT_EXCLUDES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.nuxt',
  'target',
  'vendor',
  '.venv',
  'venv',
  '__pycache__',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx',
  '.py', '.go', '.rs', '.java', '.kt', '.swift',
  '.php', '.rb', '.c', '.h', '.cpp', '.cc', '.cxx', '.hpp', '.hh',
  '.cs', '.dart',
  '.json', '.yml', '.yaml', '.toml',
  '.md', '.txt',
]);

const ALLOWED_FILES = new Set([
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

function normalizePath(raw) {
  if (!raw) return raw;
  return String(raw)
    .trim()
    .replace(/^[\s("'[]+/g, '')
    .replace(/[\s),;:"'\]]+$/g, '');
}

function resolvePath(file, baseDir) {
  if (!file) return null;
  if (path.isAbsolute(file)) return file;
  return path.join(baseDir, file);
}

/**
 * Resolve a file reference extracted from untrusted log text, confined to the
 * project subtree. Absolute paths (e.g. `/etc/passwd` in a Python traceback)
 * are rejected unless they already live inside baseDir, preventing arbitrary
 * file exfiltration through crafted error logs.
 */
function resolveRefPath(file, baseDir) {
  if (!file) return null;
  const absolute = path.isAbsolute(file) ? file : path.join(baseDir, file);
  const normalized = path.normalize(absolute);
  const relative = path.relative(baseDir, normalized);
  if (relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`))) {
    // Reject references that only look contained; a symlink inside the repo
    // must not be able to expose a file outside it to the LLM.
    if (existsSync(normalized)) {
      try {
        const realBase = realpathSync(baseDir);
        const realFile = realpathSync(normalized);
        const realRelative = path.relative(realBase, realFile);
        if (realRelative === '' || (realRelative !== '..' && !realRelative.startsWith(`..${path.sep}`))) {
          return realFile;
        }
        return null;
      } catch {
        return null;
      }
    }
    return normalized;
  }
  return null;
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

function hasAllowedExtension(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext);
}

function shouldExclude(name, excludes) {
  return excludes.has(name);
}

async function collectFilesFromDir(dirPath, options, out) {
  const excludes = options.excludes || DEFAULT_EXCLUDES;
  const maxFiles = options.maxFiles || 12;
  if (out.length >= maxFiles) return;
  let entries = [];
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (shouldExclude(entry.name, excludes)) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      await collectFilesFromDir(full, options, out);
    } else if (entry.isFile()) {
      if (ALLOWED_FILES.has(entry.name) || hasAllowedExtension(full)) {
        out.push(full);
      }
    }
  }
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

  const contextLines = Math.max(5, Number(options.contextLines ?? 80));
  const center = Number.isFinite(line) ? line : undefined;
  const snippet = await readSnippetFromStream(resolvedPath, center, contextLines, maxBytes);

  return {
    mode: 'snippet',
    startLine: snippet.startLine,
    endLine: snippet.endLine,
    content: formatNumberedLines(snippet.lines, snippet.startLine),
    totalLines: snippet.totalLines,
    truncated: snippet.truncated,
  };
}

async function readSnippetFromStream(resolvedPath, centerLine, contextLines, maxBytes) {
  const startLine = Math.max(1, (centerLine || 1) - contextLines);
  const endLine = centerLine ? centerLine + contextLines : startLine + contextLines * 2;
  return new Promise((resolve, reject) => {
    const stream = createReadStream(resolvedPath, { encoding: 'utf8' });
    let buffer = '';
    let lines = [];
    let bytes = 0;
    let truncated = false;
    let currentLine = 0;

    const pushLine = (line) => {
      currentLine += 1;
      if (currentLine >= startLine && currentLine <= endLine) {
        lines.push(line);
      }
    };

    stream.on('data', (chunk) => {
      bytes += Buffer.byteLength(chunk, 'utf8');
      buffer += chunk;
      const parts = buffer.split('\n');
      buffer = parts.pop() || '';
      for (const line of parts) {
        pushLine(line);
        if (currentLine >= endLine) {
          stream.destroy();
          break;
        }
      }
      if (bytes >= maxBytes && currentLine < endLine) {
        truncated = true;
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
      if (buffer && currentLine < endLine) {
        pushLine(buffer);
      }
      resolve({
        lines,
        startLine,
        endLine: Math.min(endLine, currentLine),
        totalLines: currentLine,
        truncated,
      });
    });
  });
}

export async function buildFixContext({
  logText,
  baseDir,
  options = {},
}) {
  const maxBlocks = Number(options.maxBlocks ?? 20);
  const maxLinesPerBlock = Number(options.maxLinesPerBlock ?? 120);
  const blocks = extractErrorBlocks(logText, { maxBlocks, maxLinesPerBlock });
  const requestedBlock = Math.max(0, Number(options.block ?? 0));
  let blockIndex = 0;
  let errorBlock;
  if (blocks.length) {
    // `--block` is a zero-based index, matching the documented contract.
    blockIndex = Math.min(blocks.length - 1, requestedBlock);
    errorBlock = blocks[blockIndex];
  } else {
    errorBlock = logText.trim();
  }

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
  const maxTotalChars = Math.max(1000, Number(options.maxTotalChars ?? 400000));
  const selected = files.slice(0, maxFiles);
  const fileContexts = [];
  let includedChars = 0;

  const refByFile = new Map(refs.map(r => [r.file, r]));
  for (const file of selected) {
    const ref = refByFile.get(file) || {};
    const isUserInclude = includes.includes(file);
    const resolved = isUserInclude ? resolvePath(file, baseDir) : resolveRefPath(file, baseDir);
    if (!resolved) {
      fileContexts.push({
        file,
        resolved: null,
        missing: true,
        error: 'path escapes project root',
      });
      continue;
    }
    if (!existsSync(resolved)) {
      fileContexts.push({
        file,
        resolved,
        missing: true,
      });
      continue;
    }

    let context;
    try {
      context = await readFileContext(resolved, ref.line, options);
      context.content = redactText(context.content).redacted;
    } catch (err) {
      fileContexts.push({
        file,
        resolved,
        missing: true,
        error: err.message,
      });
      continue;
    }
    fileContexts.push({
      file,
      resolved,
      missing: false,
      line: ref.line,
      col: ref.col,
      context,
    });
    includedChars += context.content.length;
    if (includedChars >= maxTotalChars) break;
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

export async function buildPwdContext({
  baseDir,
  files = [],
  dirs = [],
  discover = false,
  options = {},
}) {
  const resolvedFiles = [];
  const excludes = new Set([...(options.exclude || []), ...DEFAULT_EXCLUDES]);
  const maxFiles = Math.max(1, Number(options.maxFiles ?? 12));
  const maxTotalChars = Math.max(1000, Number(options.maxTotalChars ?? 400000));

  for (const file of files) {
    const resolved = resolvePath(file, baseDir);
    if (!resolved) continue;
    resolvedFiles.push(resolved);
  }

  const dirList = [];
  for (const dir of dirs) {
    const resolved = resolvePath(dir, baseDir);
    if (!resolved) continue;
    dirList.push(resolved);
  }

  if (discover) {
    dirList.push(baseDir);
  }

  for (const dir of dirList) {
    if (resolvedFiles.length >= maxFiles) break;
    await collectFilesFromDir(dir, { maxFiles, excludes }, resolvedFiles);
  }

  const unique = [];
  const seen = new Set();
  for (const filePath of resolvedFiles) {
    if (!filePath) continue;
    const rel = path.relative(baseDir, filePath);
    if (seen.has(rel)) continue;
    seen.add(rel);
    unique.push(filePath);
  }

  let totalBytes = 0;
  let includedChars = 0;
  const fileContexts = [];
  for (const filePath of unique.slice(0, maxFiles)) {
    const rel = path.relative(baseDir, filePath);
    if (!existsSync(filePath)) {
      fileContexts.push({ file: rel, resolved: filePath, missing: true });
      continue;
    }
    const stats = await stat(filePath);
    totalBytes += stats.size || 0;
    let context;
    try {
      context = await readFileContext(filePath, undefined, options);
    } catch (err) {
      fileContexts.push({ file: rel, resolved: filePath, missing: true, error: err.message });
      continue;
    }
    fileContexts.push({
      file: rel,
      resolved: filePath,
      missing: false,
      context,
      bytes: stats.size || 0,
    });
    includedChars += context.content.length;
    if (includedChars >= maxTotalChars) break;
  }

  const contextLines = [];
  contextLines.push(`Project root: ${baseDir}`);
  contextLines.push(`Files included: ${fileContexts.length}`);
  if (fileContexts.length === 0) {
    contextLines.push('No files collected.');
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
    .filter(f => !f.missing)
    .map(f => f.context.content)
    .join('\n')
    .slice(0, 20000);

  return {
    files: fileContexts,
    contextText: contextLines.join('\n'),
    detectionText,
    totalBytes,
  };
}
