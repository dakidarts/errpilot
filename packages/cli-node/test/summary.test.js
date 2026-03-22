import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeAnalyses,
  getSummaryObservability,
  clearSummaryHistory,
  listSummaryEvents,
} from '../src/summary.js';

test('summarizeAnalyses returns expected top buckets and confidence', () => {
  clearSummaryHistory();
  const summary = summarizeAnalyses([
    {
      meta: { language: 'python', provider: 'openai', model: 'gpt-4.1-mini', analysisConfidence: { score: 0.8 } },
      sections: { error_detected: 'TypeError: x\nextra' },
      location: { file: 'app.py' },
    },
    {
      meta: { language: 'python', provider: 'openai', model: 'gpt-4.1-mini', analysisConfidence: { score: 0.6 } },
      sections: { error_detected: 'TypeError: x' },
      location: { file: 'app.py' },
    },
    {
      meta: { language: 'javascript', provider: 'ollama', model: 'mistral', analysisConfidence: { score: 0.5 } },
      sections: { error_detected: 'ReferenceError: y' },
      location: { file: 'index.js' },
    },
  ], {
    command: 'batch',
    mode: 'analyze',
    provider: 'mixed',
    model: 'mixed',
  });
  assert.equal(summary.total, 3);
  assert.equal(summary.topLanguages[0].key, 'python');
  assert.equal(summary.topErrorTypes[0].key, 'TypeError: x');
  assert.equal(summary.topFiles[0].key, 'app.py');
  assert.equal(summary.avgConfidenceScore, 0.63);
});

test('summary observability tracks runs and clear works', () => {
  clearSummaryHistory();
  summarizeAnalyses([
    {
      meta: { language: 'go', provider: 'openai', model: 'gpt-4.1-mini', analysisConfidence: { score: 0.7 } },
      sections: { error_detected: 'panic: outage' },
      location: { file: 'main.go' },
    },
  ], {
    command: 'batch',
    mode: 'analyze',
    provider: 'openai',
    model: 'gpt-4.1-mini',
    ci: true,
  });
  const snapshot = getSummaryObservability({ top: 2, recent: 2 });
  assert.equal(snapshot.summary.totalRuns, 1);
  assert.equal(snapshot.summary.totalItems, 1);
  assert.equal(snapshot.topCommands[0].name, 'batch');
  assert.equal(listSummaryEvents({ limit: 1 }).length, 1);
  clearSummaryHistory();
  const empty = getSummaryObservability();
  assert.equal(empty.summary.totalRuns, 0);
});
