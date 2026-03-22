import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiffIntelligence, formatDiffIntelligenceReport } from '../src/diff-intel.js';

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
  assert.equal(typeof intel.generatedAt, 'string');
  assert.equal(intel.summary.filesChanged, 1);
  assert.equal(intel.summary.totalAdded, 2);
  assert.equal(intel.hunks[0].filePath, 'auth.js');
  assert.equal(intel.hunks[0].file, 'auth.js');
  assert.equal(typeof intel.hunks[0].startLine, 'number');
  assert.equal(intel.hunks[0].line, intel.hunks[0].startLine);
  assert.equal(typeof intel.hunks[0].summary, 'string');
  assert.ok(['medium', 'high', 'low'].includes(intel.hunks[0].risk));
  assert.ok(intel.hotspots.length >= 1);
  assert.equal(intel.hotspots[0].file, intel.hotspots[0].filePath);
  assert.equal(intel.hotspots[0].line, intel.hotspots[0].startLine);
});

test('diff intelligence formatter filters by risk', () => {
  const diff = [
    'diff --git a/db.sql b/db.sql',
    '+++ b/db.sql',
    '@@ -1,0 +1,2 @@',
    '+DROP TABLE users;',
    '+DELETE FROM sessions;',
    'diff --git a/tests/auth.test.js b/tests/auth.test.js',
    '+++ b/tests/auth.test.js',
    '@@ -1,0 +1,2 @@',
    '+describe("auth", () => {})',
    '+expect(true).toBe(true)',
  ].join('\n');
  const intel = buildDiffIntelligence(diff);
  const report = formatDiffIntelligenceReport(intel, { risk: 'high', top: 5 });
  assert.ok(report.includes('Diff Intelligence Snapshot'));
  assert.ok(report.includes('Hotspots:'));
});
