/**
 * Configuration manager.
 * Uses `conf` package to persist user settings.
 */

import path from 'node:path';
import Conf from 'conf';
import { getProviderPreset, PROVIDER_PRESETS } from './providers/presets.js';

const PROVIDER_IDS = Object.keys(PROVIDER_PRESETS).filter((id) => !PROVIDER_PRESETS[id]?.deprecated);

const CONFIG_SCHEMA = {
    provider: {
      type: 'string',
      default: 'ollama',
      enum: PROVIDER_IDS,
    },
    providerFallbacks: {
      type: 'array',
      default: [],
    },
    providerAutoFallback: {
      type: 'boolean',
      default: true,
    },
    model: {
      type: 'string',
      default: '',
    },
    ollamaHost: {
      type: 'string',
      default: 'http://localhost:11434',
    },
    lmstudioHost: {
      type: 'string',
      default: 'http://localhost:1234',
    },
    openaiKey: {
      type: 'string',
      default: '',
    },
    openaiModel: {
      type: 'string',
      default: 'gpt-4.1-mini',
    },
    reasoningEffort: {
      type: 'string',
      default: 'medium',
      enum: ['none', 'low', 'medium', 'high', 'xhigh'],
    },
    maxOutputTokens: {
      type: 'number',
      default: 8192,
    },
    anthropicKey: {
      type: 'string',
      default: '',
    },
    anthropicModel: {
      type: 'string',
      default: '',
    },
    googleKey: {
      type: 'string',
      default: '',
    },
    googleModel: {
      type: 'string',
      default: '',
    },
    mistralKey: {
      type: 'string',
      default: '',
    },
    mistralModel: {
      type: 'string',
      default: '',
    },
    alibabaKey: {
      type: 'string',
      default: '',
    },
    alibabaModel: {
      type: 'string',
      default: '',
    },
    kimiKey: {
      type: 'string',
      default: '',
    },
    kimiModel: {
      type: 'string',
      default: '',
    },
    deepseekKey: {
      type: 'string',
      default: '',
    },
    deepseekModel: {
      type: 'string',
      default: '',
    },
    xaiKey: {
      type: 'string',
      default: '',
    },
    xaiModel: {
      type: 'string',
      default: '',
    },
    zaiKey: {
      type: 'string',
      default: '',
    },
    zaiModel: {
      type: 'string',
      default: '',
    },
    nvidiaKey: {
      type: 'string',
      default: '',
    },
    nvidiaModel: {
      type: 'string',
      default: '',
    },
    llamaKey: {
      type: 'string',
      default: '',
    },
    llamaModel: {
      type: 'string',
      default: '',
    },
    metaModel: {
      type: 'string',
      default: '',
    },
    nemotronModel: {
      type: 'string',
      default: '',
    },
    compatKey: {
      type: 'string',
      default: '',
    },
    compatModel: {
      type: 'string',
      default: '',
    },
    openaiCompatibleKey: {
      type: 'string',
      default: '',
    },
    openaiCompatibleModel: {
      type: 'string',
      default: '',
    },
    ollamaModel: {
      type: 'string',
      default: 'mistral',
    },
    lmstudioModel: {
      type: 'string',
      default: '',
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
    telemetry: {
      type: 'boolean',
      default: false,
    },
    telemetryEndpoint: {
      type: 'string',
      default: '',
    },
    telemetryEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    telemetryTimeoutMs: {
      type: 'number',
      default: 2000,
    },
    telemetrySampleRate: {
      type: 'number',
      default: 1,
    },
    telemetryMaxPayloadBytes: {
      type: 'number',
      default: 24000,
    },
    mcpEnabled: {
      type: 'boolean',
      default: false,
    },
    mcpServers: {
      type: 'array',
      default: [],
    },
    mcpServerConfigs: {
      type: 'array',
      default: [],
    },
    mcpTimeoutMs: {
      type: 'number',
      default: 3500,
    },
    mcpMaxContextChars: {
      type: 'number',
      default: 5000,
    },
    mcpEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    mcpMaxCalls: {
      type: 'number',
      default: 3,
    },
    mcpCustomPaths: {
      type: 'array',
      default: [],
    },
    ragEnabled: {
      type: 'boolean',
      default: false,
    },
    ragTopK: {
      type: 'number',
      default: 4,
    },
    ragMaxChars: {
      type: 'number',
      default: 3500,
    },
    ragEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    ragAutoBuild: {
      type: 'boolean',
      default: true,
    },
    ragCustomPaths: {
      type: 'array',
      default: [],
    },
    ragPaths: {
      type: 'array',
      default: ['docs', 'README.md', 'runbooks'],
    },
    triageEnabled: {
      type: 'boolean',
      default: false,
    },
    triageEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    triageProfile: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'lean', 'standard', 'deep'],
    },
    confidenceCalibrate: {
      type: 'boolean',
      default: true,
    },
    skillsEnabled: {
      type: 'boolean',
      default: true,
    },
    skillsEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    skillsCustomPaths: {
      type: 'array',
      default: [],
    },
    skillsMaxSelected: {
      type: 'number',
      default: 4,
    },
    skillsContextMaxChars: {
      type: 'number',
      default: 5200,
    },
    memoryEnabled: {
      type: 'boolean',
      default: true,
    },
    memoryTopK: {
      type: 'number',
      default: 5,
    },
    memoryMaxChars: {
      type: 'number',
      default: 2400,
    },
    memoryEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    memoryCustomPaths: {
      type: 'array',
      default: [],
    },
    memoryMaxEntries: {
      type: 'number',
      default: 1200,
    },
    promptTopK: {
      type: 'number',
      default: 4,
    },
    promptMaxChars: {
      type: 'number',
      default: 2800,
    },
    promptEnvironment: {
      type: 'string',
      default: 'auto',
      enum: ['auto', 'dev', 'prod'],
    },
    promptCustomPaths: {
      type: 'array',
      default: [],
    },
    selfHealMaxAttempts: {
      type: 'number',
      default: 3,
    },
    selfHealValidateCommand: {
      type: 'string',
      default: '',
    },
    selfHealEnabled: {
      type: 'boolean',
      default: false,
    },
    policyEnabled: {
      type: 'boolean',
      default: true,
    },
    policyMaxLineLength: {
      type: 'number',
      default: 140,
    },
    streamDiffIntelligence: {
      type: 'boolean',
      default: false,
    },
    teamMemoryEnabled: {
      type: 'boolean',
      default: true,
    },
    runtimeSloTarget: {
      type: 'number',
      default: 99.9,
    },
    runtimeSloWindowHours: {
      type: 'number',
      default: 24,
    },
    patchPreviewVerifyCommand: {
      type: 'string',
      default: '',
    },
    patchPreviewVerifyTimeout: {
      type: 'number',
      default: 300,
    },
    commandTimeout: {
      type: 'number',
      default: 600,
    },
    requestTimeout: {
      type: 'number',
      default: 30,
    },
    requestRetries: {
      type: 'number',
      default: 1,
    },
    retryBackoff: {
      type: 'number',
      default: 0.4,
    },
    debug: {
      type: 'boolean',
      default: false,
    },
    security: {
      type: 'boolean',
      default: false,
    },
    compact: {
      type: 'boolean',
      default: false,
    },
    highlight: {
      type: 'boolean',
      default: true,
    },
    pilotAiGroupEnabled: {
      type: 'boolean',
      default: false,
    },
    pilotSemanticMergeThreshold: {
      type: 'number',
      default: 0.74,
    },
    pilotSemanticLexicalThreshold: {
      type: 'number',
      default: 0.62,
    },
    pilotSemanticEmbeddingThreshold: {
      type: 'number',
      default: 0.84,
    },
    pilotProviderEmbeddings: {
      type: 'boolean',
      default: true,
    },
    pilotEmbeddingModel: {
      type: 'string',
      default: '',
    },
    pilotEmbeddingCacheTtlHours: {
      type: 'number',
      default: 24,
    },
    pilotEmbeddingCacheMax: {
      type: 'number',
      default: 400,
    },
    autopatchPolicy: {
      type: 'string',
      default: 'balanced',
    },
    autopatchMaxLines: {
      type: 'number',
      default: 0,
    },
    autopatchMaxAttempts: {
      type: 'number',
      default: 0,
    },
    autopatchMinConfidence: {
      type: 'number',
      default: -1,
    },
};

// Provider presets are the source of truth for provider-specific config fields.
for (const preset of Object.values(PROVIDER_PRESETS)) {
  for (const key of [preset.apiKeyConfig, preset.modelConfig]) {
    if (key && !CONFIG_SCHEMA[key]) CONFIG_SCHEMA[key] = { type: 'string', default: '' };
  }
}

function createFallbackConfigStore() {
  const data = {};
  for (const [key, value] of Object.entries(CONFIG_SCHEMA)) {
    data[key] = value?.default;
  }
  return {
    get(key) {
      return data[key];
    },
    set(key, value) {
      data[key] = value;
    },
    delete(key) {
      delete data[key];
    },
    get store() {
      return { ...data };
    },
  };
}

let configStore = null;

function getConfigStore() {
  if (configStore) return configStore;
  try {
    const explicitDir = String(process.env.ERRPILOT_CONFIG_DIR || '').trim();
    const xdgDir = String(process.env.XDG_CONFIG_HOME || '').trim();
    const cwd = explicitDir || (xdgDir ? path.join(xdgDir, 'errpilot') : '');
    configStore = new Conf({
      projectName: 'errpilot',
      schema: CONFIG_SCHEMA,
      ...(cwd ? { cwd } : {}),
      // API keys live in this file; keep it owner-readable only (default 0o666).
      configFileMode: 0o600,
    });
  } catch {
    // Fall back to in-memory config when filesystem-backed storage is unavailable.
    configStore = createFallbackConfigStore();
  }
  return configStore;
}

/**
 * Get a config value.
 * @param {string} key
 * @returns {any}
 */
export function getConfigSchema() {
  return { ...CONFIG_SCHEMA };
}

export function getConfig(key) {
  return getConfigStore().get(key);
}

/**
 * Set a config value.
 * @param {string} key
 * @param {any} value
 */
export function setConfig(key, value) {
  getConfigStore().set(key, value);
}

/**
 * Get all config values.
 * @returns {object}
 */
export function getAllConfig() {
  return getConfigStore().store;
}

/**
 * Delete a config value.
 * @param {string} key
 */
export function deleteConfig(key) {
  getConfigStore().delete(key);
}

/**
 * Reset all config values to defaults.
 */
export function resetConfig() {
  const store = getConfigStore();
  const known = new Set(Object.keys(CONFIG_SCHEMA));
  for (const key of Object.keys(store.store)) {
    if (!known.has(key)) store.delete(key);
  }
  for (const [key, schema] of Object.entries(CONFIG_SCHEMA)) {
    store.set(key, schema.default);
  }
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

  if (activeProvider === 'ollama') return getConfig('ollamaModel');
  if (activeProvider === 'lmstudio') return getConfig('lmstudioModel');
  if (activeProvider === 'openai') return getConfig('openaiModel');

  const preset = getProviderPreset(activeProvider);
  if (preset?.modelConfig) {
    const model = getConfig(preset.modelConfig);
    if (model) return model;
    if (activeProvider === 'openai-compatible') return getConfig('compatModel');
  }

  return '';
}

function parseBooleanLike(value, fallback = false) {
  if (value == null) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  }
  return fallback;
}

function parseProviderFallbackInput(input) {
  if (Array.isArray(input)) {
    return input
      .flatMap((item) => String(item || '').split(/[,\n]/g))
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof input === 'string') {
    const normalized = input.trim();
    if (!normalized) return [];
    return normalized
      .split(/[,\n]/g)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

const AUTO_FALLBACK_ORDER = PROVIDER_IDS.filter((id) => {
  const preset = getProviderPreset(id);
  if (!preset) return false;
  if (preset.deprecated) return false;
  if (!preset.type) return false;
  return true;
});

const MAX_AUTO_FALLBACKS = 3;

/**
 * Auto-fallback must never fan a failed request out to every known provider.
 * Only include cloud providers that already have both credentials and a model
 * configured, and cap the chain. Local providers stay out of the automatic
 * chain because reachability is unknown; users can add them explicitly with
 * `providerFallbacks`.
 */
function providerReadyForAutoFallback(provider, providerApiKeys = {}) {
  const preset = getProviderPreset(provider);
  if (!preset || preset.deprecated) return false;
  if (preset.type === 'ollama' || preset.type === 'lmstudio') return false;
  const hasKey = Boolean(
    providerApiKeys[provider]
    || (preset.apiKeyEnv && process.env[preset.apiKeyEnv])
    || (preset.apiKeyConfig && getConfig(preset.apiKeyConfig))
    || (provider === 'openai-compatible' && getConfig('compatKey'))
  );
  if (!hasKey) return false;
  return Boolean(getEffectiveModel(provider));
}

function buildAutoFallbackProviders(primaryProvider, providerApiKeys = {}) {
  return AUTO_FALLBACK_ORDER
    .filter((provider) => provider !== primaryProvider && providerReadyForAutoFallback(provider, providerApiKeys))
    .slice(0, MAX_AUTO_FALLBACKS);
}

function resolveSingleProviderConfig(provider, {
  modelOverride,
  baseUrlOverride,
  apiKeyOverride,
  providerApiKeys = {},
  allowMissing = false,
} = {}) {
  const preset = getProviderPreset(provider);
  if (!preset) {
    throw new Error(`Unknown provider "${provider}".`);
  }

  const providerModelOverride = modelOverride || process.env.ERRPILOT_MODEL || getConfig('model');
  const model = providerModelOverride || getEffectiveModel(provider);
  const host = provider === 'ollama'
    ? (process.env.OLLAMA_HOST || getConfig('ollamaHost'))
    : provider === 'lmstudio'
      ? (process.env.LMSTUDIO_HOST || getConfig('lmstudioHost'))
      : undefined;

  const apiKey = apiKeyOverride
    || process.env.ERRPILOT_API_KEY
    || providerApiKeys[provider]
    || (preset.apiKeyEnv ? process.env[preset.apiKeyEnv] : undefined)
    || (preset.apiKeyConfig ? getConfig(preset.apiKeyConfig) : undefined)
    || (provider === 'openai-compatible' ? getConfig('compatKey') : undefined);

  const baseUrl = baseUrlOverride || preset.baseUrl;

  if (!allowMissing) {
    if (!model) {
      throw new Error(`Model is required for provider "${provider}".`);
    }
    if (!apiKey && preset.type !== 'ollama' && preset.type !== 'lmstudio') {
      throw new Error(`API key is required for provider "${provider}".`);
    }
  }

  return {
    provider,
    type: preset.type,
    model,
    host,
    apiKey,
    baseUrl,
    apiKeyEnv: preset.apiKeyEnv,
    apiKeyConfig: preset.apiKeyConfig,
    modelConfig: preset.modelConfig,
  };
}

/**
 * Resolve the provider, considering env vars and config.
 * CLI flags take priority > env vars > config.
 * @param {object} options - CLI options
 * @returns {{ provider: string, model: string, host?: string, apiKey?: string }}
 */
export function resolveProviderConfig(options = {}) {
  const provider = options.provider || process.env.ERRPILOT_PROVIDER || getConfig('provider');
  const modelOverride = options.model || process.env.ERRPILOT_MODEL || getConfig('model');
  const apiKeyOverride = options.apiKey;
  const baseUrlOverride = options.baseUrl;
  const fallbackInput = options.providerFallbacks
    ?? process.env.ERRPILOT_PROVIDER_FALLBACKS
    ?? getConfig('providerFallbacks');
  const manualFallbacks = parseProviderFallbackInput(fallbackInput);
  const unknownFallbacks = manualFallbacks.filter((item) => !getProviderPreset(item));
  if (unknownFallbacks.length > 0) {
    throw new Error(`Unknown fallback provider(s): ${unknownFallbacks.join(', ')}`);
  }
  const autoFallbackRaw = options.providerAutoFallback
    ?? process.env.ERRPILOT_PROVIDER_AUTO_FALLBACK
    ?? getConfig('providerAutoFallback');
  const providerAutoFallback = parseBooleanLike(autoFallbackRaw, true);
  const providerApiKeys = options.providerApiKeys && typeof options.providerApiKeys === 'object'
    ? options.providerApiKeys
    : {};
  const autoFallbacks = providerAutoFallback ? buildAutoFallbackProviders(provider, providerApiKeys) : [];
  const providerFallbacks = [...new Set([...manualFallbacks, ...autoFallbacks])]
    .filter((item) => item !== provider);
  const primary = resolveSingleProviderConfig(provider, {
    modelOverride,
    baseUrlOverride,
    apiKeyOverride,
    providerApiKeys,
    allowMissing: true,
  });
  const fallbacks = providerFallbacks.map((fallbackProvider) => resolveSingleProviderConfig(fallbackProvider, {
    providerApiKeys,
    allowMissing: true,
  }));

  return {
    ...primary,
    providerFallbacks,
    providerAutoFallback,
    fallbacks,
  };
}
