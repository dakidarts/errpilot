/**
 * Provider factory.
 * Returns the correct LLM query function based on configuration.
 */

import { queryOllama, isOllamaAvailable } from './ollama.js';
import { queryLmStudio, isLmStudioAvailable } from './lmstudio.js';
import { queryOpenAICompatible } from './openai-compatible.js';
import { queryAnthropic } from './anthropic.js';
import { queryGoogle } from './google.js';
import { getProviderPreset } from './presets.js';

/**
 * Query the configured LLM provider.
 * @param {object} config - Resolved provider config
 * @param {string} config.provider - 'ollama' or 'openai'
 * @param {string} config.model - Model name
 * @param {string} [config.host] - Ollama host
 * @param {string} [config.apiKey] - OpenAI API key
 * @param {object} prompt - The prompt to send
 * @param {string} prompt.system - System prompt
 * @param {string} prompt.user - User message
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
export async function queryProvider(config, prompt) {
  const preset = getProviderPreset(config.provider);
  const type = preset?.type || config.type;

  if (type === 'ollama') {
    const host = config.host || 'http://localhost:11434';

    const available = await isOllamaAvailable(host);
    if (!available) {
      throw new Error(
        `Cannot connect to Ollama at ${host}\n\n` +
        'Make sure Ollama is installed and running:\n' +
        '  1. Install: https://ollama.ai\n' +
        '  2. Start:   ollama serve\n' +
        `  3. Pull a model: ollama pull ${config.model}\n\n` +
        'Or switch to another provider:\n' +
        '  errpilot --provider openai "your error"'
      );
    }

    return queryOllama({
      host,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
    });
  }

  if (type === 'lmstudio') {
    const host = config.host || 'http://localhost:1234';

    const available = await isLmStudioAvailable(host);
    if (!available) {
      throw new Error(
        `Cannot connect to LM Studio at ${host}\n\n` +
        'Make sure LM Studio server is running and the API is enabled.\n' +
        'Then select a model and try again.'
      );
    }

    if (!config.model) {
      throw new Error('LM Studio model is required. Set lmstudioModel or use --model.');
    }

    return queryLmStudio({
      host,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
    });
  }

  if (!config.model) {
    throw new Error(`Model is required for provider "${config.provider}". Set it via --model or config.`);
  }

  if (!config.apiKey && type !== 'ollama') {
    const hintEnv = config.apiKeyEnv ? `export ${config.apiKeyEnv}=...` : 'set the provider API key';
    const hintCfg = config.apiKeyConfig ? `errpilot config set ${config.apiKeyConfig} ...` : 'set the provider API key';
    throw new Error(
      `API key is required for provider "${config.provider}".\n` +
      'Set it via:\n' +
      `  • Environment variable: ${hintEnv}\n` +
      `  • Config: ${hintCfg}`
    );
  }

  if (type === 'anthropic') {
    return queryAnthropic({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
    });
  }

  if (type === 'google') {
    return queryGoogle({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
    });
  }

  return queryOpenAICompatible({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    system: prompt.system,
    user: prompt.user,
  });
}
