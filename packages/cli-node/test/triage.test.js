import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import {
  runMultiAgentTriage,
  getTriageObservability,
  clearTriageHistory,
} from '../src/triage.js';

async function withHistoryFile(name, fn) {
  const historyFile = path.join(os.tmpdir(), `errpilot-triage-${name}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const prev = process.env.ERRPILOT_TRIAGE_HISTORY_FILE;
  process.env.ERRPILOT_TRIAGE_HISTORY_FILE = historyFile;
  try {
    await fn();
  } finally {
    if (typeof prev === 'string') process.env.ERRPILOT_TRIAGE_HISTORY_FILE = prev;
    else delete process.env.ERRPILOT_TRIAGE_HISTORY_FILE;
    try {
      rmSync(historyFile, { force: true });
    } catch {
      // no-op
    }
  }
}

test('multi-agent triage returns lanes and consensus', async () => {
  const queryProvider = async (_cfg, prompt) => ({
    text: prompt.user.includes('Lane outputs:') ? 'CONSENSUS BLOCK' : `LANE ${prompt.user.split('\n')[0]}`,
    stats: {},
  });

  const result = await runMultiAgentTriage({
    errorText: 'TypeError: x is undefined',
    detection: { language: 'javascript' },
    context: 'ctx',
    mode: 'analyze',
    queryProvider,
    providerConfig: { provider: 'mock' },
  });

  assert.equal(result.stats.laneCount, 3);
  assert.equal(result.stats.failedLanes, 0);
  assert.equal(result.stats.profile, 'standard');
  assert.equal(typeof result.lanes.root_cause, 'string');
  assert.equal(result.consensus, 'CONSENSUS BLOCK');
});

test('triage observability records and clears history', async () => {
  await withHistoryFile('obs', async () => {
    clearTriageHistory();
    const queryProvider = async () => ({ text: 'ok', stats: {} });
    await runMultiAgentTriage({
      errorText: 'panic: service degraded',
      detection: { language: 'go' },
      context: '',
      mode: 'fix',
      queryProvider,
      providerConfig: { provider: 'openai', model: 'gpt-4.1-mini' },
      triageEnvironment: 'prod',
      triageProfile: 'deep',
    });
    const payload = getTriageObservability({ top: 3, recent: 5 });
    assert.equal(payload.summary.total, 1);
    assert.equal(payload.summary.providers, 1);
    assert.equal(payload.topProfiles[0].name, 'deep');
    clearTriageHistory();
    const empty = getTriageObservability();
    assert.equal(empty.summary.total, 0);
  });
});
