import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  recordTeamMemory,
  searchSimilarFixes,
  getTeamMemoryStats,
  detectMemorySources,
  buildMemoryContext,
} from '../src/team-memory.js';

test('team memory records and retrieves similar fixes', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-memory-'));
  recordTeamMemory({
    signature: 'TypeError undefined',
    outcome: 'accepted',
    summary: 'added null guard',
    diffPreview: 'if (!x) return',
  }, { rootDir: root });

  const hits = searchSimilarFixes('undefined null guard', { rootDir: root, topK: 3 });
  assert.ok(hits.length >= 1);

  const stats = getTeamMemoryStats({ rootDir: root });
  assert.ok(stats.total >= 1);
});

test('memory sources include builtin adapter', () => {
  const sources = detectMemorySources();
  const builtin = sources.find((item) => item.id === 'errpilot-builtin-memory');
  assert.ok(builtin);
  assert.equal(builtin.exists, true);
  assert.ok(Number(builtin.entryCount || 0) > 0);
});

test('memory context infers production from incident text', () => {
  const ctx = buildMemoryContext('SEV1 production incident with rollback and 5xx', {
    enabled: true,
    mode: 'fix',
    environment: 'auto',
  });
  assert.equal(ctx.environment, 'prod');
  assert.ok(Array.isArray(ctx.matches));
});
