import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { writeFileSync, rmSync } from 'node:fs';
import {
  loadIncidentInput,
  buildFailingTestFirstPrompt,
  recordIncidentEvent,
  getIncidentObservability,
  clearIncidentHistory,
} from '../src/incident.js';

async function withHistoryFile(name, fn) {
  const historyFile = path.join(
    os.tmpdir(),
    `errpilot-incident-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
  );
  const prev = process.env.ERRPILOT_INCIDENT_HISTORY_FILE;
  process.env.ERRPILOT_INCIDENT_HISTORY_FILE = historyFile;
  try {
    await fn(historyFile);
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_INCIDENT_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_INCIDENT_HISTORY_FILE;
    try {
      rmSync(historyFile, { force: true });
    } catch {
      // no-op
    }
  }
}

test('loadIncidentInput parses JSON payload and records ingest event', async () => {
  await withHistoryFile('ingest', async (historyFile) => {
    const incidentFile = `${historyFile}.incident.json`;
    writeFileSync(incidentFile, JSON.stringify({
      event_id: 'evt-123',
      exception: {
        values: [{
          type: 'TypeError',
          value: 'Cannot read property x of undefined',
          stacktrace: {
            frames: [
              { filename: 'src/app.js', lineno: 42, function: 'handle' },
            ],
          },
        }],
      },
    }), 'utf8');
    try {
      clearIncidentHistory();
      const incident = await loadIncidentInput(incidentFile, {
        command: 'incident',
        mode: 'fix',
        source: 'test',
      });
      assert.equal(incident.sourceType, 'file');
      assert.equal(incident.payloadFormat, 'json');
      assert.equal(incident.incidentId, 'evt-123');
      assert.ok(String(incident.errorText).includes('TypeError'));
      const prompt = buildFailingTestFirstPrompt(incident);
      assert.ok(prompt.includes('Incident-to-fix mode enabled.'));
      const snapshot = getIncidentObservability({ top: 3, recent: 3 });
      assert.equal(snapshot.summary.total, 1);
      assert.equal(snapshot.summary.ingests, 1);
      assert.equal(snapshot.topSourceTypes[0]?.name, 'file');
    } finally {
      rmSync(incidentFile, { force: true });
    }
  });
});

test('incident observability tracks fix outcomes and clear works', async () => {
  await withHistoryFile('fix', async () => {
    clearIncidentHistory();
    recordIncidentEvent({
      stage: 'fix',
      command: 'incident',
      mode: 'fix',
      source: 'test',
      sourceType: 'url',
      provider: 'openai',
      model: 'gpt-4.1-mini',
      success: true,
      confidenceScore: 0.77,
      rawChars: 1200,
      errorChars: 300,
    });
    recordIncidentEvent({
      stage: 'fix',
      command: 'incident',
      mode: 'fix',
      source: 'test',
      sourceType: 'stdin',
      provider: 'openai',
      model: 'gpt-4.1-mini',
      success: false,
      error: 'provider timeout',
      rawChars: 900,
      errorChars: 220,
    });
    const payload = getIncidentObservability({ top: 5, recent: 5, stage: 'fix' });
    assert.equal(payload.summary.total, 2);
    assert.equal(payload.summary.failed, 1);
    assert.equal(payload.summary.success, 1);
    assert.ok(Array.isArray(payload.topModels));
    assert.ok(Array.isArray(payload.topSources));
    clearIncidentHistory();
    const empty = getIncidentObservability();
    assert.equal(empty.summary.total, 0);
  });
});
