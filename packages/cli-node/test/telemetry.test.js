import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearTelemetryHistory,
  sendTelemetry,
  getTelemetryObservability,
  listTelemetryEvents,
} from '../src/telemetry.js';

test('telemetry observability tracks skipped and dropped events', async () => {
  clearTelemetryHistory();

  await sendTelemetry('analyze', { provider: 'openai', mode: 'analyze' }, { enabled: false });
  await sendTelemetry('analyze', { provider: 'openai', mode: 'analyze' }, { enabled: true, endpoint: '' });
  await sendTelemetry(
    'analyze',
    { blob: 'x'.repeat(3000), provider: 'openai', mode: 'analyze' },
    {
      enabled: true,
      endpoint: 'http://localhost:9/telemetry',
      sampleRate: 1,
      maxPayloadBytes: 256,
      timeoutMs: 400,
    }
  );

  const payload = getTelemetryObservability({ top: 3, recent: 5 });
  assert.equal(payload.summary.total, 3);
  assert.equal(payload.summary.skipped, 2);
  assert.equal(payload.summary.dropped, 1);
  assert.equal(payload.summary.sent, 0);
  clearTelemetryHistory();
});

test('telemetry records successful send and recent event metadata', async () => {
  clearTelemetryHistory();
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 202 });

  try {
    const ok = await sendTelemetry(
      'fix',
      { provider: 'openai', model: 'gpt-4.1-mini', mode: 'fix', command: 'fix' },
      { enabled: true, endpoint: 'https://example.com/telemetry', sampleRate: 1, timeoutMs: 800 }
    );
    assert.equal(ok, true);

    const snapshot = getTelemetryObservability({ top: 2, recent: 2 });
    assert.equal(snapshot.summary.total, 1);
    assert.equal(snapshot.summary.sent, 1);
    assert.equal(snapshot.summary.failed, 0);
    assert.equal(snapshot.topEvents[0].name, 'fix');

    const recent = listTelemetryEvents({ limit: 1 });
    assert.equal(recent.length, 1);
    assert.equal(recent[0].status, 'sent');
    assert.equal(recent[0].event, 'fix');
    assert.equal(recent[0].environment, 'prod');
  } finally {
    globalThis.fetch = previousFetch;
    clearTelemetryHistory();
  }
});
