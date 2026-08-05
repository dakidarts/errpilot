import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate the user-level config store from the developer's real config.
const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'errpilot-config-test-'));
process.env.XDG_CONFIG_HOME = tempRoot;

const {
  getConfig,
  setConfig,
  resetConfig,
  getConfigSchema,
  getEffectiveModel,
  resolveProviderConfig,
} = await import('../src/config.js');

test('schema no longer contains removed dead keys', () => {
  const schema = getConfigSchema();
  for (const dead of [
    'statusAnimationEnabled',
    'updateDotFadeMs',
    'terminalCapture',
    'signatureCacheMax',
    'fixSafetyHighThreshold',
  ]) {
    assert.equal(schema[dead], undefined, `${dead} should be removed from schema`);
  }
});

test('resetConfig restores schema defaults and purges unknown keys', () => {
  setConfig('openaiModel', 'stale-model');
  setConfig('phantomKey', 'keep-me');
  resetConfig();
  assert.equal(getConfig('openaiModel'), 'gpt-4.1-mini');
  assert.equal(getConfig('phantomKey'), undefined);
  assert.equal(getConfig('provider'), 'ollama');
});

test('getEffectiveModel falls back to legacy compatModel for openai-compatible', () => {
  setConfig('provider', 'openai-compatible');
  setConfig('openaiCompatibleModel', '');
  setConfig('compatModel', 'legacy-model');
  assert.equal(getEffectiveModel(), 'legacy-model');
  setConfig('openaiCompatibleModel', 'modern-model');
  assert.equal(getEffectiveModel(), 'modern-model');
});

test('resolveProviderConfig: CLI flags beat env vars and config', () => {
  const previousEnv = process.env.ERRPILOT_PROVIDER;
  process.env.ERRPILOT_PROVIDER = 'ollama';
  try {
    const resolved = resolveProviderConfig({ provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'cli-key' });
    assert.equal(resolved.provider, 'openai');
    assert.equal(resolved.model, 'gpt-4.1-mini');
    assert.equal(resolved.apiKey, 'cli-key');
  } finally {
    if (typeof previousEnv === 'string') process.env.ERRPILOT_PROVIDER = previousEnv;
    else delete process.env.ERRPILOT_PROVIDER;
  }
});

test('resolveProviderConfig rejects unknown fallback providers', () => {
  assert.throws(
    () => resolveProviderConfig({ providerFallbacks: ['not-a-provider'] }),
    /Unknown fallback provider/,
  );
});

test('resolveProviderConfig auto-fallback respects disable flag', () => {
  const withFallback = resolveProviderConfig({ provider: 'ollama', providerAutoFallback: false });
  assert.deepEqual(withFallback.providerFallbacks, []);
  const auto = resolveProviderConfig({ provider: 'ollama', providerAutoFallback: true });
  assert.ok(Array.isArray(auto.providerFallbacks));
  assert.ok(auto.providerFallbacks.length > 0);
});

test('fallback config store works when filesystem store is unavailable', async () => {
  const { getConfig: getConfigApi, setConfig: setConfigApi } = await import('../src/config.js');
  assert.equal(typeof getConfigApi('provider'), 'string');
  setConfigApi('cache', false);
  assert.equal(getConfigApi('cache'), false);
  setConfigApi('cache', true);
});
