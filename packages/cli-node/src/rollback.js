import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

export function getTouchedDiffPaths(diffBody = '') {
  const paths = [];
  const seen = new Set();
  for (const line of String(diffBody).split('\n')) {
    if (!line.startsWith('+++ ')) continue;
    const raw = line.slice(4).trim();
    if (!raw || raw === '/dev/null') continue;
    const normalized = raw.replace(/^b\//, '');
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    paths.push(normalized);
  }
  return paths;
}

function normalizeCaptureInput(input) {
  if (Array.isArray(input)) {
    return input.map((item) => String(item || '').trim()).filter(Boolean);
  }
  return getTouchedDiffPaths(String(input || ''));
}

export function captureRollbackSnapshot(diffBodyOrPaths, baseDir = process.cwd()) {
  if (baseDir && typeof baseDir === 'object' && !Array.isArray(baseDir)) {
    baseDir = baseDir.baseDir || process.cwd();
  }
  const paths = normalizeCaptureInput(diffBodyOrPaths);
  return paths.map((relPath) => {
    const absPath = path.resolve(baseDir, relPath);
    if (!existsSync(absPath)) {
      return { relPath, absPath, existed: false, content: null };
    }
    return { relPath, absPath, existed: true, content: readFileSync(absPath) };
  });
}

export function restoreRollbackSnapshot(snapshot, { unstage = false } = {}) {
  if (!Array.isArray(snapshot) || snapshot.length === 0) return;
  const touched = [];
  for (const entry of snapshot) {
    touched.push(entry.relPath);
    if (entry.existed) {
      mkdirSync(path.dirname(entry.absPath), { recursive: true });
      writeFileSync(entry.absPath, entry.content);
      continue;
    }
    if (existsSync(entry.absPath)) {
      try {
        unlinkSync(entry.absPath);
      } catch {
        // ignore cleanup failures
      }
    }
  }
  if (unstage && touched.length > 0) {
    spawnSync('git', ['reset', '--', ...touched], { encoding: 'utf8' });
  }
}
