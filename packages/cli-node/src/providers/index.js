/**
 * Provider factory.
 * Returns the correct LLM query function based on configuration.
 */

import { queryOllama, isOllamaAvailable } from './ollama.js';
import { queryOpenAI } from './openai.js';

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
 * @returns {Promise<string>} The LLM response text
 */
export async function queryProvider(config, prompt) {
  if (config.provider === 'openai') {
    return queryOpenAI({
      apiKey: config.apiKey,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
    });
  }

  // Default: Ollama
  const host = config.host || 'http://localhost:11434';

  const available = await isOllamaAvailable(host);
  if (!available) {
    throw new Error(
      `Cannot connect to Ollama at ${host}\n\n` +
      'Make sure Ollama is installed and running:\n' +
      '  1. Install: https://ollama.ai\n' +
      '  2. Start:   ollama serve\n' +
      `  3. Pull a model: ollama pull ${config.model}\n\n` +
      'Or switch to OpenAI:\n' +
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
