import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recordTeamMemory, searchSimilarFixes, getTeamMemoryStats } from '../src/team-memory.js';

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
  assert.equal(stats.total, 1);
});
