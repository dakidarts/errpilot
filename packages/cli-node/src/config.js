/**
 * Configuration manager.
 * Uses `conf` package to persist user settings.
 */

import Conf from 'conf';

const config = new Conf({
  projectName: 'errpilot',
  schema: {
    provider: {
      type: 'string',
      default: 'ollama',
      enum: ['ollama', 'openai'],
    },
    model: {
      type: 'string',
      default: '',
    },
    ollamaHost: {
      type: 'string',
      default: 'http://localhost:11434',
    },
    openaiKey: {
      type: 'string',
      default: '',
    },
    openaiModel: {
      type: 'string',
      default: 'gpt-4o-mini',
    },
    ollamaModel: {
      type: 'string',
      default: 'mistral',
    },
    cache: {
      type: 'boolean',
      default: true,
    },
    cacheTtlHours: {
      type: 'number',
      default: 48,
    },
    redact: {
      type: 'boolean',
      default: true,
    },
    redactEmails: {
      type: 'boolean',
      default: false,
    },
    theme: {
      type: 'string',
      default: 'neon',
    },
    customThemes: {
      type: 'object',
      default: {},
    },
    customThemesOnly: {
      type: 'boolean',
      default: false,
    },
  },
});

/**
 * Get a config value.
 * @param {string} key
 * @returns {any}
 */
export function getConfig(key) {
  return config.get(key);
}

/**
 * Set a config value.
 * @param {string} key
 * @param {any} value
 */
export function setConfig(key, value) {
  config.set(key, value);
}

/**
 * Get all config values.
 * @returns {object}
 */
export function getAllConfig() {
  return config.store;
}

/**
 * Delete a config value.
 * @param {string} key
 */
export function deleteConfig(key) {
  config.delete(key);
}

/**
 * Get the effective model name for a provider.
 * @param {string} [provider] - The provider to get the model for (defaults to active provider)
 * @returns {string}
 */
export function getEffectiveModel(provider) {
  const activeProvider = provider || getConfig('provider');
  const modelOverride = getConfig('model');

  if (modelOverride) return modelOverride;

  return activeProvider === 'openai'
    ? getConfig('openaiModel')
    : getConfig('ollamaModel');
}

/**
 * Resolve the provider, considering env vars and config.
 * CLI flags take priority > env vars > config.
 * @param {object} options - CLI options
 * @returns {{ provider: string, model: string, host?: string, apiKey?: string }}
 */
export function resolveProviderConfig(options = {}) {
  const provider = options.provider || process.env.errpilot_PROVIDER || getConfig('provider');
  const model = options.model || process.env.errpilot_MODEL || getEffectiveModel(provider);
  const host = process.env.OLLAMA_HOST || getConfig('ollamaHost');
  const apiKey = process.env.OPENAI_API_KEY || getConfig('openaiKey');

  return { provider, model, host, apiKey };
}
