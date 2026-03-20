import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildRuntimeFingerprint,
  buildSemanticClusterKey,
  classifyRuntimeSeverity,
  inferRuntimeInsight,
  ingestRuntimeEvents,
  ingestRuntimeText,
  getRuntimeEvents,
  getLastRuntimeEvent,
  getRuntimeClusterStats,
  clearRuntimeWorkspace,
} from '../src/pilot.js';

const workspaceRoot = path.join(tmpdir(), 'errpilot-pilot-test-workspace');

test('runtime fingerprint is stable for similar traces', () => {
  const a = 'TypeError: Cannot read properties of undefined\n at src/app.js:42:10';
  const b = 'TypeError: Cannot read properties of undefined\n at src/app.js:99:12';
  assert.equal(buildRuntimeFingerprint(a), buildRuntimeFingerprint(b));
});

test('semantic cluster key is stable for similar root causes', () => {
  const a = 'API payload schema mismatch causes undefined property access in 12 services';
  const b = 'API payload schema mismatch causes undefined property access in 99 services';
  assert.equal(buildSemanticClusterKey(a), buildSemanticClusterKey(b));
});

test('classifyRuntimeSeverity detects critical patterns', () => {
  assert.equal(classifyRuntimeSeverity('fatal: out of memory in worker'), 'critical');
  assert.equal(classifyRuntimeSeverity('TypeError: x is undefined'), 'error');
  assert.equal(classifyRuntimeSeverity('warn: retrying request'), 'warning');
});

test('inferRuntimeInsight returns null-guard guidance for undefined call errors', () => {
  const insight = inferRuntimeInsight('TypeError: undefined is not a function');
  assert.match(insight.rootCause, /nullable object/i);
  assert.match(insight.suggestion, /null\/type guard/i);
});

test('ingestRuntimeText stores events and grouped clusters', () => {
  clearRuntimeWorkspace({ workspaceRoot });
  const text = [
    'TypeError: undefined is not a function',
    '    at src/user.js:42:10',
    '',
    'TypeError: undefined is not a function',
    '    at src/user.js:100:11',
  ].join('\n');

  const result = ingestRuntimeText(text, {
    source: 'test.log',
    workspaceRoot,
    maxBlocks: 10,
  });

  assert.equal(result.ingested >= 1, true);
  const events = getRuntimeEvents({ workspaceRoot, limit: 10 });
  assert.ok(events.length >= 1);

  const last = getLastRuntimeEvent({ workspaceRoot });
  assert.ok(last);
  assert.equal(last.source, 'test.log');

  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 5 });
  assert.ok(clusters.length >= 1);
  assert.ok(clusters[0].count >= 1);
});

test('ingestRuntimeEvents supports semantic grouping mode', () => {
  clearRuntimeWorkspace({ workspaceRoot });
  const events = [
    {
      id: 'evt1',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'TypeError: undefined is not a function',
      block: 'TypeError: undefined is not a function',
      fingerprint: buildRuntimeFingerprint('TypeError: undefined is not a function'),
      location: {},
      rootCause: 'Nullable object was accessed without guard',
      suggestion: 'Add a guard',
    },
    {
      id: 'evt2',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'TypeError: cannot read properties of undefined',
      block: 'TypeError: cannot read properties of undefined',
      fingerprint: buildRuntimeFingerprint('TypeError: cannot read properties of undefined'),
      location: {},
      rootCause: 'Nullable object was accessed without guard',
      suggestion: 'Add a guard',
    },
  ];

  ingestRuntimeEvents(events, { workspaceRoot, groupingMode: 'semantic' });
  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 5 });
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].groupingMode, 'semantic');
  assert.equal(clusters[0].count, 2);
});

test('semantic clustering merges lexically similar root causes with offline scorer', () => {
  clearRuntimeWorkspace({ workspaceRoot });
  const events = [
    {
      id: 'evt3',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'request timed out',
      block: 'Error: timeout while calling payments service',
      fingerprint: buildRuntimeFingerprint('timeout while calling payments service'),
      location: {},
      rootCause: 'Downstream payments service timeout caused request failure',
      suggestion: 'Add retry budget',
    },
    {
      id: 'evt4',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'request timeout',
      block: 'Error: request timed out waiting on payments API',
      fingerprint: buildRuntimeFingerprint('request timed out waiting on payments api'),
      location: {},
      rootCause: 'Downstream payments service timeout caused request failures',
      suggestion: 'Add retry budget',
    },
  ];
  ingestRuntimeEvents(events, {
    workspaceRoot,
    groupingMode: 'semantic',
    semantic: {
      semanticMergeThreshold: 0.45,
      lexicalMergeThreshold: 0.4,
      embeddingMergeThreshold: 0.8,
    },
  });
  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 10 });
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].count, 2);
});

test('semantic clustering respects strict merge threshold', () => {
  clearRuntimeWorkspace({ workspaceRoot });
  const events = [
    {
      id: 'evt5',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'connection refused',
      block: 'Error: connect ECONNREFUSED',
      fingerprint: buildRuntimeFingerprint('connect ECONNREFUSED'),
      location: {},
      rootCause: 'Downstream service is unavailable or refusing connections',
      suggestion: 'Add retry',
    },
    {
      id: 'evt6',
      ts: new Date().toISOString(),
      source: 'test.log',
      severity: 'error',
      message: 'auth token missing',
      block: 'Error: 401 unauthorized',
      fingerprint: buildRuntimeFingerprint('401 unauthorized'),
      location: {},
      rootCause: 'Missing or invalid credentials for runtime identity',
      suggestion: 'Verify token',
    },
  ];
  ingestRuntimeEvents(events, {
    workspaceRoot,
    groupingMode: 'semantic',
    semantic: {
      semanticMergeThreshold: 0.9,
      lexicalMergeThreshold: 0.9,
      embeddingMergeThreshold: 0.95,
    },
  });
  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 10 });
  assert.equal(clusters.length, 2);
});
