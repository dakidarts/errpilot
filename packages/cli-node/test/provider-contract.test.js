import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndNormalizeProviderResponse } from '../src/provider-contract.js';

test('provider contract accepts plain string response', () => {
  const out = validateAndNormalizeProviderResponse('hello');
  assert.equal(out.text, 'hello');
  assert.deepEqual(out.stats, {});
});

test('provider contract normalizes stats shape', () => {
  const out = validateAndNormalizeProviderResponse({
    text: 'ok',
    stats: {
      usage: { promptTokens: 12, completionTokens: 7, totalTokens: 19, bad: 'x' },
      performance: { tokensPerSecond: 4.5, noisy: true },
    },
  });
  assert.equal(out.text, 'ok');
  assert.deepEqual(out.stats, {
    usage: { promptTokens: 12, completionTokens: 7, totalTokens: 19 },
    performance: { tokensPerSecond: 4.5 },
  });
});

test('provider contract rejects empty response payloads', () => {
  assert.throws(
    () => validateAndNormalizeProviderResponse({ text: '   ' }),
    /Provider contract violation/
  );
});
