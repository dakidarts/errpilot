import test from 'node:test';
import assert from 'node:assert/strict';
import { runMultiAgentTriage } from '../src/triage.js';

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
  assert.equal(typeof result.lanes.root_cause, 'string');
  assert.equal(result.consensus, 'CONSENSUS BLOCK');
});
