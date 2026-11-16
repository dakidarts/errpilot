/**
 * OpenAI LLM provider.
 * Uses the OpenAI Chat Completions API over fetch (no SDK dependency).
 */

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const REASONING_MODEL_PATTERN = /^(o\d|gpt-5|reasoning)/i;

function isReasoningModel(model) {
  return typeof model === 'string' && REASONING_MODEL_PATTERN.test(model);
}

function joinUrl(baseUrl, endpoint) {
  return `${String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/g, '')}/${String(endpoint).replace(/^\/+/g, '')}`;
}

function apiError(response, body) {
  const retryAfter = response.headers.get('retry-after');
  const message = retryAfter
    ? `API error (${response.status}): ${body} (retry after ${retryAfter}s)`
    : `API error (${response.status}): ${body}`;
  const error = new Error(message);
  error.status = response.status;
  error.retryAfter = retryAfter;
  return error;
}

/**
 * Send a prompt to OpenAI and get a response.
 * @param {object} options
 * @param {string} options.apiKey - OpenAI API key
 * @param {string} [options.baseUrl] - API base URL
 * @param {string} options.model - Model name (e.g., 'gpt-5.5')
 * @param {string} options.system - System prompt
 * @param {string} options.user - User message
 * @param {number} [options.timeout=30000] - Request timeout in ms
 * @param {number} [options.maxTokens=8192] - Maximum tokens to generate
 * @param {string} [options.reasoningEffort] - Reasoning effort (none/low/medium/high/xhigh)
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
export async function queryOpenAI({ apiKey, baseUrl = DEFAULT_BASE_URL, model, system, user, timeout = 30000, maxTokens = 8192, reasoningEffort }) {
  if (!apiKey) {
    throw new Error(
      'OpenAI API key is required.\n' +
      'Set it via:\n' +
      '  • Environment variable: export OPENAI_API_KEY=sk-...\n' +
      '  • Config: errpilot config set openaiKey sk-...'
    );
  }
  if (!model) {
    throw new Error('OpenAI model is required. Set openaiModel in config or --model.');
  }
  if (!user) {
    throw new Error('User message is required.');
  }

  const reasoning = isReasoningModel(model);
  const payload = {
    model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: user },
    ],
  };

  if (reasoning) {
    payload.max_completion_tokens = maxTokens;
    if (reasoningEffort) payload.reasoning_effort = reasoningEffort;
  } else {
    payload.temperature = 0.3;
    payload.max_tokens = maxTokens;
    if (reasoningEffort) payload.reasoning_effort = reasoningEffort;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(joinUrl(baseUrl, 'chat/completions'), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw apiError(response, await response.text());
    }

    const completion = await response.json();
    const message = completion.choices?.[0]?.message;
    const text = message?.content || message?.reasoning_content || '';
    const usage = completion.usage || {};

    const promptTokens = Number.isFinite(Number(usage.prompt_tokens)) ? Number(usage.prompt_tokens) : null;
    const completionTokens = Number.isFinite(Number(usage.completion_tokens)) ? Number(usage.completion_tokens) : null;
    const totalTokens = Number.isFinite(Number(usage.total_tokens))
      ? Number(usage.total_tokens)
      : (Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null);

    const stats = {};
    if (Number.isFinite(promptTokens) || Number.isFinite(completionTokens) || Number.isFinite(totalTokens)) {
      stats.usage = {
        promptTokens: Number.isFinite(promptTokens) ? promptTokens : undefined,
        completionTokens: Number.isFinite(completionTokens) ? completionTokens : undefined,
        totalTokens: Number.isFinite(totalTokens) ? totalTokens : undefined,
      };
    }

    const requestId = response.headers.get('x-request-id');
    if (requestId) stats.requestId = requestId;
    const retryAfter = response.headers.get('retry-after') || response.headers.get('x-ratelimit-reset-tokens');
    if (retryAfter) stats.retryAfter = String(retryAfter);

    return { text, stats };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function probeOpenAIDetail(apiKey, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryOpenAI({ apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout, maxTokens: 16 });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeOpenAI(apiKey, model, timeout = 10000) {
  const result = await probeOpenAIDetail(apiKey, model, timeout);
  return result.ok;
}

export async function listModelsOpenAI(apiKey, timeout = 10000, baseUrl = DEFAULT_BASE_URL) {
  if (!apiKey) {
    throw new Error('OpenAI API key is required to list models.');
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(joinUrl(baseUrl, 'models'), {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!response.ok) {
      throw apiError(response, await response.text());
    }
    const data = await response.json();
    return (data.data || []).map((model) => model.id).filter(Boolean);
  } finally {
    clearTimeout(timeoutId);
  }
}
