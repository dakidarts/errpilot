import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRuntimeSloSignal,
  computeIncidentImpactScore,
  buildMemoryRecommendations,
  summarizeRuntimeSpikes,
  buildRuntimeBlastRadius,
  computeRuntimeIntelSnapshot,
} from '../src/runtime-intel.js';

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

test('summarizeRuntimeSpikes finds high-frequency windows', () => {
  const events = [
    { ts: '2026-03-20T10:00:00Z' },
    { ts: '2026-03-20T10:05:00Z' },
    { ts: '2026-03-20T10:10:00Z' },
    { ts: '2026-03-20T10:12:00Z' },
    { ts: '2026-03-20T10:14:00Z' },
    { ts: '2026-03-20T10:16:00Z' },
    { ts: '2026-03-20T10:18:00Z' },
    { ts: '2026-03-20T10:20:00Z' },
    { ts: '2026-03-20T10:22:00Z' },
    { ts: '2026-03-20T11:10:00Z' },
  ];
  const spikes = summarizeRuntimeSpikes(events);
  assert.ok(spikes.length >= 1);
  assert.equal(spikes[0].hour, '2026-03-20T10:00:00Z');
});

test('buildRuntimeBlastRadius includes unique sources/files and highest severity', () => {
  const blast = buildRuntimeBlastRadius([
    { severity: 'warning', source: 'api', location: { file: 'a.ts' } },
    { severity: 'critical', source: 'worker', location: { file: 'b.ts' } },
    { severity: 'error', source: 'api', location: { file: 'a.ts' } },
  ]);
  assert.equal(blast.sources, 2);
  assert.equal(blast.files, 2);
  assert.equal(blast.highestSeverity, 'critical');
});

test('computeRuntimeIntelSnapshot returns consolidated signals', () => {
  const events = [
    { id: 'e1', ts: '2026-03-20T10:00:00Z', severity: 'critical', source: 'api', location: { file: 'a.ts' }, message: 'boom' },
    { id: 'e2', ts: '2026-03-20T10:05:00Z', severity: 'error', source: 'api', location: { file: 'a.ts' }, message: 'boom again' },
  ];
  const snapshot = computeRuntimeIntelSnapshot({
    events,
    relatedEvents: events,
    query: 'TypeError',
    hits: [{ score: 0.72, outcome: 'accepted', signature: 'fix-a' }],
    stats: { total: 10, accepted: 7, rejected: 3, acceptanceRate: 0.7 },
    sloTarget: 99.9,
    sloWindowHours: 24,
    incident: events[0],
  });
  assert.equal(snapshot.totalEvents, 2);
  assert.equal(snapshot.scopeSize, 2);
  assert.equal(snapshot.blastRadius.highestSeverity, 'critical');
  assert.equal(typeof snapshot.slo.burnRate, 'number');
  assert.ok(Array.isArray(snapshot.recommendations));
});
