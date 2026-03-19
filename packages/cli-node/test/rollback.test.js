import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { captureRollbackSnapshot, restoreRollbackSnapshot, getTouchedDiffPaths } from '../src/rollback.js';

function makeTempDir(prefix = 'errpilot-rollback-') {
  const dir = path.join(tmpdir(), `${prefix}${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

test('getTouchedDiffPaths extracts changed files from unified diff', () => {
  const diff = [
    'diff --git a/src/a.js b/src/a.js',
    '--- a/src/a.js',
    '+++ b/src/a.js',
    '@@ -1 +1 @@',
    '-const a = 1;',
    '+const a = 2;',
    'diff --git a/new.txt b/new.txt',
    '--- /dev/null',
    '+++ b/new.txt',
    '@@ -0,0 +1 @@',
    '+hello',
  ].join('\n');

  const touched = getTouchedDiffPaths(diff);
  assert.deepEqual(touched, ['src/a.js', 'new.txt']);
});

test('captureRollbackSnapshot + restoreRollbackSnapshot restores edited and created files', () => {
  const root = makeTempDir();
  const srcDir = path.join(root, 'src');
  mkdirSync(srcDir, { recursive: true });

  const existingFile = path.join(srcDir, 'a.js');
  const newFile = path.join(root, 'new.txt');
  writeFileSync(existingFile, 'const a = 1;\n', 'utf8');

  const diff = [
    'diff --git a/src/a.js b/src/a.js',
    '--- a/src/a.js',
    '+++ b/src/a.js',
    '@@ -1 +1 @@',
    '-const a = 1;',
    '+const a = 2;',
    'diff --git a/new.txt b/new.txt',
    '--- /dev/null',
    '+++ b/new.txt',
    '@@ -0,0 +1 @@',
    '+hello',
  ].join('\n');

  const snapshot = captureRollbackSnapshot(diff, root);

  writeFileSync(existingFile, 'const a = 2;\n', 'utf8');
  writeFileSync(newFile, 'hello\n', 'utf8');

  restoreRollbackSnapshot(snapshot, { unstage: false });

  assert.equal(readFileSync(existingFile, 'utf8'), 'const a = 1;\n');
  assert.equal(existsSync(newFile), false);
});
