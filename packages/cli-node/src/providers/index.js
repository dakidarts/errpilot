/**
 * Provider factory.
 * Returns the correct LLM query function based on configuration.
 */

import { queryOllama, isOllamaAvailable, probeOllamaDetail } from './ollama.js';
import { queryLmStudio, isLmStudioAvailable, probeLmStudioDetail } from './lmstudio.js';
import { queryOpenAICompatible, probeOpenAICompatibleDetail } from './openai-compatible.js';
import { queryOpenAI, probeOpenAIDetail } from './openai.js';
import { queryAnthropic, probeAnthropicDetail } from './anthropic.js';
import { queryGoogle, probeGoogleDetail } from './google.js';
import { getProviderPreset } from './presets.js';
import { getConfig } from '../config.js';

const DEFAULT_QUERY_TIMEOUT = 30000;
const DEFAULT_MAX_TOKENS = 8192;
const AVAILABILITY_TTL_MS = 5000;

const availabilityCache = new Map();

async function withAvailabilityCache(host, probe) {
  const now = Date.now();
  const cached = availabilityCache.get(host);
  if (cached && now - cached.ts < AVAILABILITY_TTL_MS) {
    return cached.available;
  }
  let available = false;
  try {
    available = await probe();
  } catch {
    available = false;
  }
  availabilityCache.set(host, { ts: now, available });
  return available;
}

function retryableError(error) {
  const message = summarizeError(error).toLowerCase();
  const statusMatch = message.match(/\b(?:api error|http)\s*\(?(\d{3})\)?/i);
  const statusCode = statusMatch ? Number(statusMatch[1]) : null;
  if (Number.isFinite(statusCode)) {
    if (statusCode >= 500 || statusCode === 429) return true;
  }
  return /timed out|timeout|aborted|econnrefused|enotfound|econnreset|network|fetch failed|socket hang up|rate limit|too many requests|service unavailable|gateway timeout|temporarily unavailable/.test(message);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(backoffSeconds, attempt) {
  const base = Math.max(0.05, Number(backoffSeconds) || 0.4) * (2 ** attempt) * 1000;
  const jitter = base * 0.25 * (Math.random() - 0.5);
  return Math.min(15000, Math.max(50, base + jitter));
}

function parseRetryAfterMs(error) {
  const message = String(error?.message || '');
  const match = message.match(/retry after (\d+(?:\.\d+)?)s/i);
  if (!match) return null;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(15000, seconds * 1000);
}

async function queryProviderWithRetries(config, prompt) {
  const timeoutSeconds = Number(getConfig('requestTimeout') ?? 30);
  const maxRetries = Math.max(0, Number(getConfig('requestRetries') ?? 1));
  const backoffSeconds = Number(getConfig('retryBackoff') ?? 0.4);

  const effectiveTimeout = Number.isFinite(prompt.timeout)
    ? prompt.timeout
    : (Number.isFinite(timeoutSeconds) && timeoutSeconds > 0 ? timeoutSeconds * 1000 : DEFAULT_QUERY_TIMEOUT);
  const effectivePrompt = { ...prompt, timeout: effectiveTimeout };

  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await queryProviderSingle(config, effectivePrompt);
    } catch (error) {
      lastError = error;
      const retryAfterMs = parseRetryAfterMs(error);
      if (attempt >= maxRetries || !retryableError(error)) throw error;
      const delay = retryAfterMs ?? retryDelayMs(backoffSeconds, attempt);
      await sleep(delay);
    }
  }
  throw lastError;
}

function summarizeError(error) {
  return String(error?.message || error || 'Unknown provider error')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifyFallbackEligibility(error) {
  const message = summarizeError(error).toLowerCase();
  const statusMatch = message.match(/\b(?:api error|http)\s*\(?(\d{3})\)?/i);
  const statusCode = statusMatch ? Number(statusMatch[1]) : null;
  if (Number.isFinite(statusCode)) {
    if (statusCode >= 500) return { shouldFallback: true, reason: `http-${statusCode}` };
    if ([401, 403, 404, 408, 409, 425, 429].includes(statusCode)) {
      return { shouldFallback: true, reason: `http-${statusCode}` };
    }
  }
  const fallbackPatterns = [
    ['missing-api-key', /api key is required|missing api key|no api key/],
    ['missing-model', /model is required|model .*not found|unknown model/],
    ['connectivity', /cannot connect|not reachable|connection refused|econnrefused|enotfound|network|fetch failed|socket hang up|timed out|timeout|aborted/],
    ['rate-limit', /rate limit|too many requests/],
    ['provider-unavailable', /service unavailable|temporarily unavailable|gateway timeout/],
  ];
  for (const [reason, pattern] of fallbackPatterns) {
    if (pattern.test(message)) {
      return { shouldFallback: true, reason };
    }
  }
  return { shouldFallback: false, reason: 'non-fallback-error' };
}

function formatAttemptsForError(attempts = []) {
  return attempts.map((attempt) => {
    const base = `${attempt.provider}${attempt.model ? `(${attempt.model})` : ''}`;
    if (attempt.ok) {
      return `${base}: ok${Number.isFinite(attempt.latencyMs) ? ` in ${attempt.latencyMs}ms` : ''}`;
    }
    return `${base}: ${attempt.error || 'failed'}${attempt.fallbackReason ? ` [${attempt.fallbackReason}]` : ''}`;
  }).join(' | ');
}

function withProviderExecutionStats(response, { selectedProvider, selectedModel, attempts, usedFallback }) {
  const next = response && typeof response === 'object' ? { ...response } : { text: String(response || '') };
  const existingStats = next.stats && typeof next.stats === 'object' ? next.stats : {};
  next.stats = {
    ...existingStats,
    providerExecution: {
      selectedProvider,
      selectedModel,
      usedFallback,
      attemptCount: Array.isArray(attempts) ? attempts.length : 0,
      attempts: Array.isArray(attempts) ? attempts.map((attempt) => ({ ...attempt })) : [],
    },
  };
  return next;
}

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
 * @param {number} [prompt.timeout] - Request timeout in ms
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
async function queryProviderSingle(config, prompt) {
  const preset = getProviderPreset(config.provider);
  const type = preset?.type || config.type;
  const timeout = prompt.timeout ?? DEFAULT_QUERY_TIMEOUT;
  const maxTokens = prompt.maxTokens ?? getConfig('maxOutputTokens') ?? DEFAULT_MAX_TOKENS;
  const reasoningEffort = (type === 'openai' || type === 'openai_compat')
    ? (prompt.reasoningEffort ?? getConfig('reasoningEffort'))
    : undefined;

  if (type === 'ollama') {
    const host = config.host || 'http://localhost:11434';

    const available = await withAvailabilityCache(host, () => isOllamaAvailable(host));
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
      timeout,
      maxTokens,
    });
  }

  if (type === 'lmstudio') {
    const host = config.host || 'http://localhost:1234';

    const available = await withAvailabilityCache(host, () => isLmStudioAvailable(host));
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
      timeout,
      maxTokens,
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

  if (type === 'openai') {
    return queryOpenAI({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
      timeout,
      maxTokens,
      reasoningEffort,
    });
  }

  if (type === 'anthropic') {
    return queryAnthropic({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
      timeout,
      maxTokens,
    });
  }

  if (type === 'google') {
    return queryGoogle({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      system: prompt.system,
      user: prompt.user,
      timeout,
      maxTokens,
    });
  }

  return queryOpenAICompatible({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    system: prompt.system,
    user: prompt.user,
    timeout,
    maxTokens,
    reasoningEffort,
  });
}

export async function queryProvider(config, prompt) {
  const chain = [config, ...(Array.isArray(config?.fallbacks) ? config.fallbacks : [])]
    .filter((item) => item && item.provider);
  if (chain.length === 0) {
    throw new Error('No provider configuration available.');
  }

  const attempts = [];
  let lastError = null;

  for (let index = 0; index < chain.length; index += 1) {
    const candidate = chain[index];
    const startedAt = Date.now();
    try {
      const response = await queryProviderWithRetries(candidate, prompt);
      const latencyMs = Date.now() - startedAt;
      attempts.push({
        provider: candidate.provider,
        model: candidate.model || '',
        ok: true,
        latencyMs,
      });
      return withProviderExecutionStats(response, {
        selectedProvider: candidate.provider,
        selectedModel: candidate.model || '',
        attempts,
        usedFallback: index > 0,
      });
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const classification = classifyFallbackEligibility(error);
      const attempt = {
        provider: candidate.provider,
        model: candidate.model || '',
        ok: false,
        latencyMs,
        error: summarizeError(error),
        fallbackReason: classification.reason,
      };
      attempts.push(attempt);
      lastError = error;

      const hasMoreProviders = index < chain.length - 1;
      if (!classification.shouldFallback || !hasMoreProviders) {
        const summary = formatAttemptsForError(attempts);
        const detail = summarizeError(error);
        const exhausted = hasMoreProviders ? 'Provider request failed.' : 'All provider attempts failed.';
        const message = attempts.length > 1 && summary
          ? `${exhausted} ${detail}\nAttempts: ${summary}`
          : `${exhausted} ${detail}`;
        const wrapped = new Error(message);
        wrapped.cause = error;
        wrapped.attempts = attempts;
        throw wrapped;
      }
    }
  }

  const wrapped = new Error(`Provider request failed: ${summarizeError(lastError)}`);
  wrapped.cause = lastError;
  wrapped.attempts = attempts;
  throw wrapped;
}

export async function probeProvider(config) {
  const preset = getProviderPreset(config.provider);
  const type = preset?.type || config.type;
  const timeout = 10000;

  if (type === 'ollama') {
    return probeOllamaDetail(config.host || 'http://localhost:11434', config.model || '', timeout);
  }
  if (type === 'lmstudio') {
    return probeLmStudioDetail(config.host || 'http://localhost:1234', config.model || '', timeout);
  }
  if (type === 'openai') {
    return probeOpenAIDetail(config.apiKey, config.model || '', timeout);
  }
  if (type === 'anthropic') {
    return probeAnthropicDetail(config.baseUrl, config.apiKey, config.model || '', timeout);
  }
  if (type === 'google') {
    return probeGoogleDetail(config.baseUrl, config.apiKey, config.model || '', timeout);
  }
  if (type === 'openai_compat') {
    return probeOpenAICompatibleDetail(config.baseUrl, config.apiKey, config.model || '', timeout);
  }

  return { ok: false, error: `Unknown provider type: ${type}` };
}

export { classifyFallbackEligibility, summarizeError };
