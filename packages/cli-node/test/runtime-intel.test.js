import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRuntimeSloSignal, computeIncidentImpactScore, buildMemoryRecommendations } from '../src/runtime-intel.js';

test('computeRuntimeSloSignal reports critical burn rate under heavy errors', () => {
  const events = [
    { ts: '2026-03-20T10:00:00Z', severity: 'critical' },
    { ts: '2026-03-20T10:05:00Z', severity: 'error' },
    { ts: '2026-03-20T10:10:00Z', severity: 'error' },
  ];
  const slo = computeRuntimeSloSignal(events, { target: 99.9, windowHours: 24, now: Date.parse('2026-03-20T11:00:00Z') });
  assert.equal(slo.sampleSize, 3);
  assert.equal(slo.status, 'critical');
  assert.ok(slo.burnRate > 1);
});

test('computeIncidentImpactScore scales with severity, spikes, and blast radius', () => {
  const low = computeIncidentImpactScore({
    occurrences: 2,
    highestSeverity: 'warning',
    spikes: [],
    blastRadius: { sources: 1, files: 1 },
  });
  const high = computeIncidentImpactScore({
    occurrences: 7,
    highestSeverity: 'critical',
    spikes: [{ hour: '2026-03-20T10:00:00Z', count: 6 }],
    blastRadius: { sources: 4, files: 5 },
  });
  assert.equal(low.level, 'low');
  assert.equal(high.level, 'high');
  assert.ok(high.score > low.score);
});

test('buildMemoryRecommendations nudges learning when corpus is sparse', () => {
  const recs = buildMemoryRecommendations({
    query: 'TypeError undefined function',
    hits: [],
    stats: { total: 1, accepted: 0, rejected: 1 },
  });
  assert.ok(recs.some((item) => /sparse/i.test(item)));
  assert.ok(recs.some((item) => /record/i.test(item)));
});
