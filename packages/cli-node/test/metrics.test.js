import test from 'node:test';
import assert from 'node:assert/strict';
import { clearMetrics, recordCommandMetric, recordProviderMetric, getObservabilityMetrics } from '../src/metrics.js';

test('observability metrics computes command cache hit rate', () => {
  clearMetrics();
  recordCommandMetric({ command: 'analyze', provider: 'openai', model: 'gpt-x', cached: true, durationMs: 100 });
  recordCommandMetric({ command: 'analyze', provider: 'openai', model: 'gpt-x', cached: false, durationMs: 300 });
  const out = getObservabilityMetrics();
  assert.equal(out.commands.analyze.total, 2);
  assert.equal(out.commands.analyze.cacheHitRate, 50);
  assert.equal(Math.round(out.commands.analyze.avgDurationMs), 200);
});

test('observability metrics includes provider success rates', () => {
  clearMetrics();
  recordProviderMetric({ provider: 'ollama', model: 'mistral', ok: true, latencyMs: 120 });
  recordProviderMetric({ provider: 'ollama', model: 'mistral', ok: false, latencyMs: 240 });
  const out = getObservabilityMetrics();
  assert.equal(out.providers.ollama.total, 2);
  assert.equal(out.providers.ollama.successRate, 50);
});
