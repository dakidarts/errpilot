import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';

const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'errpilot-context-test-'));
process.env.ERRPILOT_CONTEXT_HISTORY_FILE = path.join(tempRoot, 'context-history.json');

const {
  buildContextFromPaths,
  listContextEvents,
  getContextObservability,
  clearContextHistory,
} = await import('../src/context.js');

after(async () => {
  delete process.env.ERRPILOT_CONTEXT_HISTORY_FILE;
  await rm(tempRoot, { recursive: true, force: true });
});

test('context observability records directory context builds', async () => {
  clearContextHistory();
  const srcDir = path.join(tempRoot, 'src');
  await mkdir(srcDir, { recursive: true });
  await writeFile(path.join(srcDir, 'app.py'), 'print("ok")\n');
  await writeFile(path.join(srcDir, 'util.ts'), 'export const ok = true;\n');

  const payload = await buildContextFromPaths({
    paths: ['src'],
    baseDir: tempRoot,
    options: {
      contextMaxFiles: 5,
      contextLines: 20,
      contextMaxBytes: 10000,
      contextCommand: 'analyze',
      contextMode: 'analyze',
      contextSource: 'test-node',
    },
  });

  assert.ok(String(payload.contextText || '').includes('Context roots:'));
  assert.ok(Array.isArray(payload.files));
  assert.ok(payload.files.length >= 1);

  const snapshot = getContextObservability({ source: 'test-node', top: 3, recent: 5 });
  assert.equal(snapshot.summary.total, 1);
  assert.equal(snapshot.summary.success, 1);
  assert.equal(snapshot.summary.failed, 0);
  assert.ok((snapshot.byStrategy.directories?.total || 0) >= 1);
  assert.equal(listContextEvents({ source: 'test-node', limit: 1 }).length, 1);
});

test('context observability records failed builds and can clear history', async () => {
  clearContextHistory();
  const srcDir = path.join(tempRoot, 'src-fail');
  await mkdir(srcDir, { recursive: true });
  await writeFile(path.join(srcDir, 'main.js'), 'throw new Error("x");\n');

  await assert.rejects(async () => {
    await buildContextFromPaths({
      paths: ['src-fail'],
      // @ts-ignore - intentional invalid input for failure-path observability
      baseDir: undefined,
      options: {
        contextCommand: 'run',
        contextMode: 'analyze',
        contextSource: 'test-node',
      },
    });
  });

  const failedOnly = getContextObservability({ source: 'test-node', success: 'false' });
  assert.equal(failedOnly.summary.total, 1);
  assert.equal(failedOnly.summary.failed, 1);
  assert.equal(failedOnly.summary.success, 0);

  clearContextHistory();
  const empty = getContextObservability({ source: 'test-node' });
  assert.equal(empty.summary.total, 0);
});
