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

test('observability metrics includes summary and percentile fields', () => {
  clearMetrics();
  recordProviderMetric({ provider: 'openai', model: 'gpt-4.1', ok: true, latencyMs: 90 });
  recordProviderMetric({ provider: 'openai', model: 'gpt-4.1', ok: true, latencyMs: 210 });
  recordCommandMetric({ command: 'fix', provider: 'openai', model: 'gpt-4.1', cached: false, durationMs: 100 });
  recordCommandMetric({ command: 'fix', provider: 'openai', model: 'gpt-4.1', cached: true, durationMs: 400 });
  const out = getObservabilityMetrics();
  assert.equal(out.summary.totalProviderCalls, 2);
  assert.equal(out.summary.totalCommandRuns, 2);
  assert.equal(out.summary.overallProviderSuccessRate, 100);
  assert.equal(out.summary.overallCacheHitRate, 50);
  assert.ok(out.providers.openai.latencyP95Ms >= 90);
  assert.ok(out.commands.fix.durationP95Ms >= 100);
  assert.equal(out.topProviders[0].name, 'openai');
  assert.equal(out.topCommands[0].name, 'fix');
});
