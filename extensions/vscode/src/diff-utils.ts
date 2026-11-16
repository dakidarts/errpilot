import * as fs from 'fs';
import * as path from 'path';

/**
 * Resolve a diff path against a workspace root and refuse anything that
 * escapes it. LLM-generated patches are untrusted input: `+++ b/../../x` or
 * an absolute path must never be able to read or overwrite files outside the
 * project. Existing files are resolved through symlinks so a link inside the
 * workspace cannot be used to escape it.
 *
 * Returns the absolute, safe path or null when the path is outside the root.
 */
export function resolveWorkspacePath(baseDir: string, filePath: string): string | null {
  if (!baseDir || !filePath) return null;
  const base = path.resolve(baseDir);
  const candidate = path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(base, filePath);
  if (!isPathInside(base, candidate)) return null;

  try {
    const realBase = fs.realpathSync(base);
    const realCandidate = fs.realpathSync(candidate);
    return isPathInside(realBase, realCandidate) ? realCandidate : null;
  } catch {
    // Target does not exist yet: validate the nearest existing parent.
    try {
      const realBase = fs.realpathSync(base);
      const realParent = fs.realpathSync(path.dirname(candidate));
      return isPathInside(realBase, realParent, true) ? candidate : null;
    } catch {
      return null;
    }
  }
}

function isPathInside(base: string, candidate: string, allowEqual = false): boolean {
  const relative = path.relative(base, candidate);
  if (relative === '') return allowEqual;
  return !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

export type DiffBlock = {
  filePath: string;
  patch: string;
  added: number;
  removed: number;
  hunks: number;
  risk: string;
  sizeBytes: number;
  language: string;
  hunkHeaders: string[];
  hunkSnippets: string[];
  hunkPatches: string[];
};

export function extractDiff(text: string): string | null {
  // Strategy 1: Fenced code block with diff language
  const fenced = text.match(/```diff\n([\s\S]*?)\n```/i);
  if (fenced) return fenced[1].trim();

  // Strategy 2: Fenced code block without language tag (common LLM output)
  const fencedGeneric = text.match(/```\n([\s\S]*?)\n```/);
  if (fencedGeneric && (fencedGeneric[1].includes('diff --git') || fencedGeneric[1].includes('--- ') || fencedGeneric[1].includes('@@ '))) {
    return fencedGeneric[1].trim();
  }

  // Strategy 3: Git diff format
  const idx = text.indexOf('diff --git');
  if (idx >= 0) return text.slice(idx).trim();

  // Strategy 4: Unified diff --- / +++ pattern
  const plusMinus = text.match(/(^---[\s\S]*?^\+\+\+)/m);
  if (plusMinus) return plusMinus[0].trim();

  // Strategy 5: Look for @@ hunk headers (minimal diff)
  const hunkOnly = text.match(/((?:^@@[\s\S]*?)(?:\n|$))+/m);
  if (hunkOnly) return hunkOnly[0].trim();

  return null;
}

export function isValidDiff(diff: string): boolean {
  if (!diff || !diff.trim()) return false;

  const lines = diff.split('\n');
  let hasFileHeader = false;
  let hasHunk = false;

  for (const line of lines) {
    if (line.startsWith('diff --git') || line.startsWith('--- ')) {
      hasFileHeader = true;
    }
    if (line.startsWith('@@')) {
      hasHunk = true;
      const hunkMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (!hunkMatch) return false;
    }
  }

  return hasFileHeader && hasHunk;
}

export function countDiffChangedLines(diffBody: string): number {
  return diffBody.split('\n').filter((line) => {
    if (line.startsWith('+++') || line.startsWith('---')) return false;
    if (line.startsWith('@@') || line.startsWith('diff --git') || line.startsWith('index ')) return false;
    return line.startsWith('+') || line.startsWith('-');
  }).length;
}

export function parsePatchBlocks(
  diff: string,
  getFileStats: (filePath: string) => { sizeBytes: number; language: string }
): DiffBlock[] {
  const trimmed = diff.trim();
  if (!trimmed) return [];
  const chunks = trimmed.split(/^diff --git /m).filter(Boolean);
  const blocks = chunks.map((chunk) => `diff --git ${chunk}`.trim());
  return blocks.map((block) => {
    const match = block.match(/^\+\+\+\s+b\/(.+)$/m) || block.match(/^\+\+\+\s+(.+)$/m);
    const filePath = match ? match[1].trim() : '';
    const added = block.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).length;
    const removed = block.split('\n').filter((line) => line.startsWith('-') && !line.startsWith('---')).length;
    const hunks = block.split('\n').filter((line) => line.startsWith('@@')).length;
    const risk = classifyRisk(filePath, added, removed, hunks);
    const stats = getFileStats(filePath);
    const hunkHeaders = block.split('\n').filter((line) => line.startsWith('@@'));
    const hunkSnippets = extractHunkSnippets(block);
    const hunkPatches = buildHunkPatches(block);
    return { filePath, patch: block, added, removed, hunks, risk, sizeBytes: stats.sizeBytes, language: stats.language, hunkHeaders, hunkSnippets, hunkPatches };
  }).filter((entry) => entry.filePath.length > 0);
}

export function extractFirstHunkLine(patch: string): number | null {
  const match = patch.match(/\+\+\+\s+b\/[^\n]+\n@@\s*-\d+(?:,\d+)?\s+\+(\d+)/);
  if (match) return Number(match[1]);
  const alt = patch.match(/@@\s*-\d+(?:,\d+)?\s+\+(\d+)/);
  return alt ? Number(alt[1]) : null;
}

function extractHunkSnippets(patch: string): string[] {
  const lines = patch.split('\n');
  const snippets: string[] = [];
  let buffer: string[] = [];
  let inHunk = false;
  for (const line of lines) {
    if (line.startsWith('@@')) {
      if (buffer.length) {
        snippets.push(buffer.join('\n'));
      }
      buffer = [line];
      inHunk = true;
      continue;
    }
    if (inHunk) {
      buffer.push(line);
      if (buffer.length >= 10) {
        snippets.push(buffer.join('\n'));
        buffer = [];
        inHunk = false;
      }
    }
  }
  if (buffer.length) snippets.push(buffer.join('\n'));
  return snippets;
}

function buildHunkPatches(fullPatch: string): string[] {
  const lines = fullPatch.split('\n');
  const headerLines: string[] = [];
  const hunks: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('@@')) break;
    headerLines.push(line);
    i += 1;
  }
  while (i < lines.length) {
    if (!lines[i].startsWith('@@')) {
      i += 1;
      continue;
    }
    const hunk: string[] = [];
    while (i < lines.length && (hunk.length === 0 || !lines[i].startsWith('@@') || hunk.length === 0)) {
      if (hunk.length > 0 && lines[i].startsWith('@@')) break;
      hunk.push(lines[i]);
      i += 1;
    }
    hunks.push([...headerLines, ...hunk].join('\n'));
  }
  return hunks;
}

function classifyRisk(filePath: string, added: number, removed: number, hunks: number): string {
  const lower = filePath.toLowerCase();
  const risky = ['auth', 'security', 'crypto', 'payment', 'billing', 'config', '.env', 'secrets', 'token'];
  if (risky.some((key) => lower.includes(key))) return 'high';
  const total = added + removed;
  if (total > 80 || hunks >= 4) return 'medium';
  return 'low';
}
