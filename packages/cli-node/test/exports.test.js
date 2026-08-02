import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.join(__dirname, '..');

function readPkg() {
  return JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));
}

test('every package.json exports subpath resolves to a real file', () => {
  const pkg = readPkg();
  const exportsMap = pkg.exports || {};
  const entries = Object.entries(exportsMap).filter(([key]) => key.startsWith('./'));
  assert.ok(entries.length >= 20, 'expected a populated exports map');

  const missing = [];
  for (const [subpath, target] of entries) {
    const abs = path.resolve(pkgRoot, String(target));
    if (!existsSync(abs)) missing.push(`${subpath} -> ${target}`);
  }
  assert.deepEqual(missing, [], `all exports subpaths must point to existing files (missing: ${missing.join('; ')})`);
});

test('exported modules load without throwing at import time', async () => {
  const pkg = readPkg();
  const exportsMap = pkg.exports || {};
  const jsTargets = Object.entries(exportsMap)
    .filter(([key, target]) => key.startsWith('./') && String(target).endsWith('.js'))
    .map(([, target]) => String(target));

  const failures = [];
  for (const target of jsTargets) {
    try {
      await import(path.resolve(pkgRoot, target));
    } catch (err) {
      failures.push(`${target}: ${err.message}`);
    }
  }
  assert.deepEqual(failures, [], `all exported modules must load (failed: ${failures.join('; ')})`);
});
