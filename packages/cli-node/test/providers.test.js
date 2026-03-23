import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProviderConfig } from '../src/config.js';
import { queryProvider } from '../src/providers/index.js';

test('resolveProviderConfig throws on unknown provider', () => {
  assert.throws(
    () => resolveProviderConfig({ provider: 'unknown-provider' }),
    /Unknown provider/
  );
});

test('queryProvider requires api key for openai-compatible providers', async () => {
  const prompt = { system: 'sys', user: 'user' };
  await assert.rejects(
    () => queryProvider({
      provider: 'openai',
      type: 'openai_compat',
      model: 'gpt-4.1-mini',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      apiKeyEnv: 'OPENAI_API_KEY',
      apiKeyConfig: 'openaiKey',
    }, prompt),
    /OPENAI_API_KEY/
  );
});

test('resolveProviderConfig supports explicit fallback chain', () => {
  const cfg = resolveProviderConfig({
    provider: 'ollama',
    providerAutoFallback: false,
    providerFallbacks: ['openai', 'anthropic'],
  });
  assert.equal(cfg.provider, 'ollama');
  assert.equal(cfg.providerAutoFallback, false);
  assert.deepEqual(cfg.providerFallbacks, ['openai', 'anthropic']);
  assert.equal(Array.isArray(cfg.fallbacks), true);
  assert.equal(cfg.fallbacks.length, 2);
  assert.equal(cfg.fallbacks[0].provider, 'openai');
  assert.equal(cfg.fallbacks[1].provider, 'anthropic');
});

test('queryProvider falls back and reports provider execution metadata', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.endsWith('/api/tags')) {
      return {
        ok: true,
        json: async () => ({ models: [{ name: 'mistral' }] }),
        text: async () => '',
      };
    }
    if (href.endsWith('/api/chat')) {
      return {
        ok: true,
        json: async () => ({
          message: { content: 'fallback ok' },
          prompt_eval_count: 2,
          eval_count: 3,
        }),
        text: async () => '',
      };
    }
    throw new Error(`Unexpected URL: ${href}`);
  };

  const result = await queryProvider({
    provider: 'openai',
    type: 'openai_compat',
    model: 'gpt-4.1-mini',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyConfig: 'openaiKey',
    fallbacks: [
      {
        provider: 'ollama',
        type: 'ollama',
        host: 'http://localhost:11434',
        model: 'mistral',
      },
    ],
  }, { system: 'sys', user: 'user' });

  assert.equal(result.text, 'fallback ok');
  assert.equal(result.stats?.providerExecution?.usedFallback, true);
  assert.equal(result.stats?.providerExecution?.selectedProvider, 'ollama');
  assert.equal(result.stats?.providerExecution?.attemptCount, 2);
  assert.equal(result.stats?.providerExecution?.attempts?.[0]?.provider, 'openai');
  assert.equal(result.stats?.providerExecution?.attempts?.[0]?.ok, false);
  assert.equal(result.stats?.providerExecution?.attempts?.[1]?.provider, 'ollama');
  assert.equal(result.stats?.providerExecution?.attempts?.[1]?.ok, true);
});
