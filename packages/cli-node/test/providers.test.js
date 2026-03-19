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
