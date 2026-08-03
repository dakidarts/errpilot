import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';

// Isolate the user-level metrics store per process: parallel test files
// (e.g. engine tests) record metrics into the same Conf store, which makes
// exact-count assertions flaky. XDG_CONFIG_HOME is not honored on macOS, so
// point Conf's cwd at a per-process temp dir instead.
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'errpilot-metrics-test-'));
process.env.ERRPILOT_METRICS_DIR = tempRoot;

const { clearMetrics, recordCommandMetric, recordProviderMetric, getObservabilityMetrics } = await import('../src/metrics.js');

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

test('observability metrics handles corrupted/extreme inputs robustly', () => {
  clearMetrics();
  // Corrupted latency and duration should not crash or propagate NaN
  recordProviderMetric({ provider: 'openai', model: 'gpt-4', ok: true, latencyMs: NaN });
  recordProviderMetric({ provider: 'openai', model: 'gpt-4', ok: true, latencyMs: 'not-a-number' });
  recordCommandMetric({ command: 'analyze', provider: 'openai', model: 'gpt-4', cached: true, durationMs: undefined });

  // Extreme timestamp should not throw RangeError in toIsoTs
  recordProviderMetric({ provider: 'extreme-ts', model: 'gpt-4', ok: true, latencyMs: 100 });
  const data = getObservabilityMetrics();

  assert.equal(data.providers.openai.total, 2);
  assert.equal(data.providers.openai.avgLatencyMs, 0);
  assert.equal(data.commands.analyze.total, 1);
  assert.equal(data.commands.analyze.avgDurationMs, 0);
});
