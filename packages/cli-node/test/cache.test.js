import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';

const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'errpilot-cache-test-'));
process.env.XDG_CONFIG_HOME = tempRoot;
process.env.XDG_CACHE_HOME = tempRoot;
process.env.ERRPILOT_CACHE_FORCE_FALLBACK = '1';

const {
  buildCacheKey,
  getCachedResponse,
  setCachedResponse,
  clearCache,
  getCacheObservability,
  clearCacheHistory,
} = await import('../src/cache.js');

after(async () => {
  await rm(tempRoot, { recursive: true, force: true });
});

test('buildCacheKey is stable and provider/model sensitive', () => {
  const a = buildCacheKey({
    provider: 'openai',
    model: 'gpt-4.1-mini',
    system: 'sys',
    user: 'hello',
    promptVersion: 'v1',
  });
  const b = buildCacheKey({
    provider: 'openai',
    model: 'gpt-4.1-mini',
    system: 'sys',
    user: 'hello',
    promptVersion: 'v1',
  });
  const c = buildCacheKey({
    provider: 'openai',
    model: 'gpt-5-mini',
    system: 'sys',
    user: 'hello',
    promptVersion: 'v1',
  });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('cache observability tracks set/hit/miss', () => {
  clearCache({ command: 'cache-test', mode: 'maintenance', source: 'test' });
  clearCacheHistory();
  setCachedResponse('k1', { ok: true }, 60_000, {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    command: 'analyze',
    mode: 'analyze',
    source: 'test',
  });
  const hit = getCachedResponse('k1', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    command: 'analyze',
    mode: 'analyze',
    source: 'test',
  });
  assert.deepEqual(hit, { ok: true });
  const miss = getCachedResponse('missing', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    command: 'analyze',
    mode: 'analyze',
    source: 'test',
  });
  assert.equal(miss, null);

  const snapshot = getCacheObservability({ top: 3, recent: 10 });
  assert.ok(snapshot.summary.totalEvents >= 3);
  assert.ok(snapshot.summary.sets >= 1);
  assert.ok(snapshot.summary.gets >= 2);
  assert.ok(snapshot.summary.hits >= 1);
  assert.ok(snapshot.summary.misses >= 1);
  assert.ok(snapshot.summary.activeEntries >= 1);
});

test('cache observability tracks expiry and clear', async () => {
  clearCache({ command: 'cache-test', mode: 'maintenance', source: 'test' });
  clearCacheHistory();
  setCachedResponse('short', { value: 1 }, 5, {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    command: 'fix',
    mode: 'fix',
    source: 'test',
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  const expired = getCachedResponse('short', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    command: 'fix',
    mode: 'fix',
    source: 'test',
  });
  assert.equal(expired, null);

  const cleared = clearCache({ command: 'cache-test', mode: 'maintenance', source: 'test' });
  assert.ok(Number(cleared.removedEntries) >= 0);

  const snapshot = getCacheObservability({ top: 3, recent: 10 });
  assert.ok(snapshot.summary.expired >= 1);
  assert.ok(snapshot.summary.clears >= 1);

  clearCacheHistory();
  const empty = getCacheObservability();
  assert.equal(empty.summary.totalEvents, 0);
});
