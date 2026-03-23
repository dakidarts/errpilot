import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  getTouchedDiffPaths,
  captureRollbackSnapshot,
  restoreRollbackSnapshot,
  clearRollbackHistory,
} from '../src/rollback.js';
import {
  runPlugin,
  clearPluginHistory,
} from '../src/plugins/index.js';

function makeTempDir(prefix = 'errpilot-observability-cli-') {
  const dir = path.join(tmpdir(), `${prefix}${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function runCli(args, env = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const bin = path.resolve(here, '../bin/errpilot.js');
  return spawnSync(process.execPath, [bin, ...args], {
    encoding: 'utf8',
    cwd: path.resolve(here, '..'),
    env: { ...process.env, ...env },
  });
}

test('rollback-stats command returns JSON summary and supports clear', () => {
  const historyFile = path.join(tmpdir(), `errpilot-rollback-cli-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const root = makeTempDir('errpilot-rollback-cli-root-');
  const prev = process.env.ERRPILOT_ROLLBACK_HISTORY_FILE;
  process.env.ERRPILOT_ROLLBACK_HISTORY_FILE = historyFile;
  try {
    clearRollbackHistory();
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
    const touched = getTouchedDiffPaths(diff, { command: 'fix', mode: 'fix', source: 'test-cli-node' });
    const snapshot = captureRollbackSnapshot(touched, { baseDir: root, command: 'fix', mode: 'fix', source: 'test-cli-node' });
    writeFileSync(existingFile, 'const a = 2;\n', 'utf8');
    writeFileSync(newFile, 'hello\n', 'utf8');
    restoreRollbackSnapshot(snapshot, { unstage: false, command: 'fix', mode: 'fix', source: 'test-cli-node' });

    const out = runCli(
      ['rollback-stats', '--section', 'summary', '--json', '--source', 'test-cli-node'],
      { ERRPILOT_ROLLBACK_HISTORY_FILE: historyFile },
    );
    assert.equal(out.status, 0, out.stderr || out.stdout);
    const payload = JSON.parse(out.stdout);
    assert.ok(payload.summary.total >= 3);
    assert.equal(payload.summary.failed, 0);

    const cleared = runCli(
      ['rollback-stats', '--section', 'summary', '--json', '--source', 'test-cli-node', '--clear'],
      { ERRPILOT_ROLLBACK_HISTORY_FILE: historyFile },
    );
    assert.equal(cleared.status, 0, cleared.stderr || cleared.stdout);
    const clearedPayload = JSON.parse(cleared.stdout);
    assert.equal(clearedPayload.summary.total, 0);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_ROLLBACK_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_ROLLBACK_HISTORY_FILE;
    rmSync(historyFile, { force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

test('plugins-stats command returns JSON summary and supports clear', () => {
  const historyFile = path.join(tmpdir(), `errpilot-plugins-cli-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const prev = process.env.ERRPILOT_PLUGINS_HISTORY_FILE;
  process.env.ERRPILOT_PLUGINS_HISTORY_FILE = historyFile;
  try {
    clearPluginHistory();
    runPlugin('python', 'TypeError: unsupported operand type(s)', {
      command: 'analyze',
      mode: 'analyze',
      source: 'test-cli-node',
      record: true,
    });
    const out = runCli(
      ['plugins-stats', '--section', 'summary', '--json', '--source', 'test-cli-node'],
      { ERRPILOT_PLUGINS_HISTORY_FILE: historyFile },
    );
    assert.equal(out.status, 0, out.stderr || out.stdout);
    const payload = JSON.parse(out.stdout);
    assert.equal(payload.summary.total, 1);
    assert.equal(payload.summary.matched, 1);

    const cleared = runCli(
      ['plugins-stats', '--section', 'summary', '--json', '--source', 'test-cli-node', '--clear'],
      { ERRPILOT_PLUGINS_HISTORY_FILE: historyFile },
    );
    assert.equal(cleared.status, 0, cleared.stderr || cleared.stdout);
    const clearedPayload = JSON.parse(cleared.stdout);
    assert.equal(clearedPayload.summary.total, 0);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_PLUGINS_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_PLUGINS_HISTORY_FILE;
    rmSync(historyFile, { force: true });
  }
});

test('observability commands expose JSON summary shape', () => {
  const commands = [
    'cache-stats',
    'context-stats',
    'redact-stats',
    'batch-stats',
    'incident-stats',
    'summary',
    'telemetry',
    'confidence',
    'triage',
    'plugins-stats',
    'rollback-stats',
  ];
  for (const command of commands) {
    const out = runCli([command, '--section', 'summary', '--json']);
    assert.equal(out.status, 0, `${command}: ${out.stderr || out.stdout}`);
    const payload = JSON.parse(out.stdout);
    assert.ok(payload && typeof payload === 'object', `${command}: invalid JSON payload`);
    assert.ok(Object.prototype.hasOwnProperty.call(payload, 'summary'), `${command}: missing summary`);
  }
});
