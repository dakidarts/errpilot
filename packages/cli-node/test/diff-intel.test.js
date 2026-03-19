import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiffIntelligence } from '../src/diff-intel.js';

test('diff intelligence returns hunks and risk summary', () => {
  const diff = [
    'diff --git a/auth.js b/auth.js',
    '+++ b/auth.js',
    '@@ -1,1 +1,3 @@',
    '+const token = process.env.TOKEN',
    '+if (!token) throw new Error("missing")',
  ].join('\n');

  const intel = buildDiffIntelligence(diff);
  assert.equal(intel.summary.totalHunks, 1);
  assert.ok(['medium', 'high', 'low'].includes(intel.hunks[0].risk));
});
