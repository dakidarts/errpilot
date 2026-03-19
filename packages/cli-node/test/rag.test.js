import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildRagIndex, queryRagIndex, getRagStats } from '../src/rag.js';

test('rag build/query returns hits for indexed content', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-rag-'));
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  writeFileSync(path.join(root, 'docs', 'runbook.md'), 'TypeError can happen when a value is undefined. Fix by null checks.');

  const { index } = buildRagIndex({ rootDir: root, includePaths: ['docs'] });
  assert.ok(index.filesIndexed >= 1);

  const result = queryRagIndex('TypeError undefined null checks', { rootDir: root, topK: 3 });
  assert.equal(result.reason, 'ok');
  assert.ok(result.hits.length >= 1);

  const stats = getRagStats({ rootDir: root });
  assert.equal(stats.indexed, true);
});
