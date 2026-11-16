import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate user-level stores (metrics, cache stats, histories) from parallel
// test processes and from the developer's real config.
const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'errpilot-engine-test-'));
process.env.XDG_CONFIG_HOME = tempRoot;
process.env.XDG_CACHE_HOME = tempRoot;

const FAKE_RESPONSE = {
  text: 'TypeError: boom',
  stats: {
    providerExecution: {
      selectedProvider: 'openai',
      selectedModel: 'gpt-4.1-mini',
      attempts: [{ provider: 'openai', model: 'gpt-4.1-mini', ok: true, latencyMs: 5 }],
    },
  },
};

// mock.module can only replace a module once per process (module cache), so a
// single module-scope mock dispatches to a mutable handler per test.
let queryHandler = async () => FAKE_RESPONSE;
mock.module('../src/providers/index.js', {
  exports: {
    queryProvider: (...args) => queryHandler(...args),
  },
});

function withIsolatedCache(fn) {
  return async (t) => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'errpilot-engine-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    await fn(t, root);
  };
}

function stubProvider(t, impl) {
  queryHandler = impl;
  t.after(() => {
    queryHandler = async () => FAKE_RESPONSE;
  });
}

test('analyzeErrorDetailed basic flow with mocked provider', withIsolatedCache(async (t, root) => {
  let calls = 0;
  stubProvider(t, async () => {
    calls += 1;
    return FAKE_RESPONSE;
  });
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  const result = await analyzeErrorDetailed('TypeError: boom', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    apiKey: 'x',
    cache: false,
  });
  assert.equal(calls, 1);
  assert.equal(result.raw, 'TypeError: boom');
  assert.equal(result.meta.provider, 'openai');
  assert.equal(result.meta.cached, false);
  assert.ok(result.meta.language);
}));

test('analyzeErrorDetailed redacts secrets from extra context', withIsolatedCache(async (t) => {
  let captured = null;
  stubProvider(t, async (_cfg, prompt) => {
    captured = prompt;
    return FAKE_RESPONSE;
  });
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  await analyzeErrorDetailed('TypeError: boom', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    apiKey: 'x',
    cache: false,
    extraContext: 'config snippet: OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz123456',
  });
  assert.ok(captured);
  const rendered = `${captured.system}\n${captured.user}`;
  assert.ok(!rendered.includes('sk-proj-abcdefghijklmnopqrstuvwxyz123456'));
  assert.ok(rendered.includes('[REDACTED:'));
}));

test('analyzeErrorDetailed empty input rejected', async () => {
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  await assert.rejects(() => analyzeErrorDetailed('   ', {}), /No error/);
});

test('engine cache flow: first call queries, second call hits cache', withIsolatedCache(async (t, root) => {
  let calls = 0;
  stubProvider(t, async () => {
    calls += 1;
    return FAKE_RESPONSE;
  });
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  const options = { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'x' };
  // Unique error text: the Node cache persists in a user-level store.
  const errorText = `TypeError: cache me ${Date.now()}`;
  const first = await analyzeErrorDetailed(errorText, options);
  const second = await analyzeErrorDetailed(errorText, options);
  assert.equal(calls, 1);
  assert.equal(first.meta.cached, false);
  assert.equal(second.meta.cached, true);
  assert.equal(first.raw, second.raw);
}));

test('engine cache flow: cache=false forces a fresh query', withIsolatedCache(async (t, root) => {
  let calls = 0;
  stubProvider(t, async () => {
    calls += 1;
    return FAKE_RESPONSE;
  });
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  const options = { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'x' };
  const errorText = `TypeError: cache off ${Date.now()}`;
  await analyzeErrorDetailed(errorText, options);
  await analyzeErrorDetailed(errorText, { ...options, cache: false });
  assert.equal(calls, 2);
}));

test('engine propagates provider failures', withIsolatedCache(async (t, root) => {
  stubProvider(t, async () => {
    throw new Error('provider down');
  });
  const { analyzeErrorDetailed } = await import('../src/engine.js');
  await assert.rejects(
    () => analyzeErrorDetailed('TypeError: boom', { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'x', cache: false }),
    /provider down/,
  );
}));
