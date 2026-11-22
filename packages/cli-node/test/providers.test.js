import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProviderConfig } from '../src/config.js';
import { queryProvider } from '../src/providers/index.js';
import { queryOpenAI } from '../src/providers/openai.js';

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

test('queryOpenAI uses chat completions over fetch and reports usage', async () => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      headers: new Headers({ 'x-request-id': 'req-1', 'retry-after': '2' }),
      json: async () => ({
        choices: [{ message: { content: 'hello' } }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }),
    };
  };
  try {
    const result = await queryOpenAI({
      apiKey: 'sk-test',
      baseUrl: 'https://api.example.test/v1/',
      model: 'gpt-4.1-mini',
      system: 'sys',
      user: 'user',
    });
    assert.equal(captured.url, 'https://api.example.test/v1/chat/completions');
    assert.equal(captured.options.method, 'POST');
    assert.equal(captured.options.headers.Authorization, 'Bearer sk-test');
    const body = JSON.parse(captured.options.body);
    assert.equal(body.model, 'gpt-4.1-mini');
    assert.equal(body.max_tokens, 8192);
    assert.equal(result.text, 'hello');
    assert.deepEqual(result.stats.usage, { promptTokens: 10, completionTokens: 4, totalTokens: 14 });
    assert.equal(result.stats.requestId, 'req-1');
    assert.equal(result.stats.retryAfter, '2');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Cohere preset routes requests through its OpenAI compatibility endpoint', async (t) => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return {
      ok: true,
      headers: new Headers(),
      json: async () => ({ choices: [{ message: { content: 'Cohere reply' } }] }),
    };
  };

  const result = await queryProvider({
    provider: 'cohere',
    type: 'openai_compat',
    model: 'command-a-03-2025',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    apiKey: 'test-key',
    apiKeyEnv: 'COHERE_API_KEY',
    apiKeyConfig: 'cohereKey',
    providerAutoFallback: false,
  }, { system: 'sys', user: 'user' });

  assert.equal(captured.url, 'https://api.cohere.ai/compatibility/v1/chat/completions');
  assert.equal(captured.options.headers.Authorization, 'Bearer test-key');
  assert.equal(result.text, 'Cohere reply');
});

test('queryOpenAI uses max_completion_tokens for reasoning models', async () => {
  const originalFetch = globalThis.fetch;
  let body = null;
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);
    return {
      ok: true,
      headers: new Headers(),
      json: async () => ({ choices: [{ message: { content: 'ok' } }] }),
    };
  };
  try {
    await queryOpenAI({
      apiKey: 'sk-test',
      model: 'gpt-5',
      system: 'sys',
      user: 'user',
      maxTokens: 123,
      reasoningEffort: 'high',
    });
    assert.equal(body.max_completion_tokens, 123);
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.reasoning_effort, 'high');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('queryOpenAI surfaces HTTP status for fallback classification', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 429,
    headers: new Headers({ 'retry-after': '5' }),
    text: async () => 'rate limited',
  });
  try {
    await assert.rejects(
      () => queryOpenAI({ apiKey: 'sk-test', model: 'gpt-4.1-mini', system: 'sys', user: 'user' }),
      /API error \(429\).*rate limited.*retry after 5s/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
