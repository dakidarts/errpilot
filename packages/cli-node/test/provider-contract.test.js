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
  assert.throws(
    () => validateAndNormalizeProviderResponse('   '),
    /Provider contract violation/
  );
});

test('provider contract falls back correctly when first option is empty', () => {
  const out = validateAndNormalizeProviderResponse({
    text: '',
    content: 'fallback content'
  });
  assert.equal(out.text, 'fallback content');
});

test('provider contract coerces numeric stats from strings', () => {
  const out = validateAndNormalizeProviderResponse({
    text: 'ok',
    stats: {
      usage: { promptTokens: '42', completionTokens: 10 },
      performance: { tokensPerSecond: '12.5' }
    }
  });
  assert.deepEqual(out.stats, {
    usage: { promptTokens: 42, completionTokens: 10 },
    performance: { tokensPerSecond: 12.5 }
  });
});

test('provider contract coerces non-string text candidates to string', () => {
  const out = validateAndNormalizeProviderResponse({
    text: 12345
  });
  assert.equal(out.text, '12345');
});
