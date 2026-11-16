import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import {
  captureRollbackSnapshot,
  restoreRollbackSnapshot,
  getTouchedDiffPaths,
  getRollbackObservability,
  clearRollbackHistory,
} from '../src/rollback.js';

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

test('captureRollbackSnapshot rejects symlinks that escape the workspace', () => {
  const root = makeTempDir();
  const outside = makeTempDir('errpilot-outside-');
  const outsideFile = path.join(outside, 'secret.txt');
  writeFileSync(outsideFile, 'sentinel\n', 'utf8');
  symlinkSync(outsideFile, path.join(root, 'linked.txt'));

  try {
    assert.throws(
      () => captureRollbackSnapshot(['linked.txt'], root, { record: false }),
      /symlink/i,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('captureRollbackSnapshot rejects paths that escape the workspace', () => {
  const root = makeTempDir();
  const escapeFile = path.join(tmpdir(), `errpilot-escape-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  writeFileSync(escapeFile, 'sentinel\n', 'utf8');
  const diff = [
    'diff --git a/x b/x',
    '--- a/x',
    `+++ b/${path.relative(root, escapeFile)}`,
    '@@ -1 +1 @@',
    '-x',
    '+y',
  ].join('\n');
  try {
    assert.throws(() => captureRollbackSnapshot(diff, root), /outside workspace/);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(escapeFile, { force: true });
  }
});

test('rollback observability records extract/capture/restore and clear works', () => {
  const historyFile = path.join(tmpdir(), `errpilot-rollback-observability-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const prev = process.env.ERRPILOT_ROLLBACK_HISTORY_FILE;
  process.env.ERRPILOT_ROLLBACK_HISTORY_FILE = historyFile;
  try {
    clearRollbackHistory();
    const root = makeTempDir('errpilot-rollback-observability-');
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

    const touched = getTouchedDiffPaths(diff, { command: 'fix', mode: 'fix', source: 'test-node' });
    const snapshot = captureRollbackSnapshot(touched, { baseDir: root, command: 'fix', mode: 'fix', source: 'test-node' });
    writeFileSync(existingFile, 'const a = 2;\n', 'utf8');
    writeFileSync(newFile, 'hello\n', 'utf8');
    restoreRollbackSnapshot(snapshot, { unstage: false, command: 'fix', mode: 'fix', source: 'test-node' });

    const payload = getRollbackObservability({ source: 'test-node', top: 5, recent: 5 });
    assert.equal(payload.summary.total, 3);
    assert.equal(payload.summary.success, 3);
    assert.equal(payload.summary.failed, 0);
    assert.ok(payload.byOp.extract.total >= 1);
    assert.ok(payload.byOp.capture.total >= 1);
    assert.ok(payload.byOp.restore.total >= 1);

    clearRollbackHistory();
    const empty = getRollbackObservability({ source: 'test-node' });
    assert.equal(empty.summary.total, 0);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_ROLLBACK_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_ROLLBACK_HISTORY_FILE;
    rmSync(historyFile, { force: true });
  }
});
