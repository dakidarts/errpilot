/**
 * OpenAI LLM provider.
 * Uses the OpenAI API for cloud-based inference.
 */

import OpenAI from 'openai';

/**
 * Send a prompt to OpenAI and get a response.
 * @param {object} options
 * @param {string} options.apiKey - OpenAI API key
 * @param {string} options.model - Model name (e.g., 'gpt-5.5')
 * @param {string} options.system - System prompt
 * @param {string} options.user - User message
 * @param {number} [options.timeout=30000] - Request timeout in ms
 * @param {number} [options.maxTokens=8192] - Maximum tokens to generate
 * @param {string} [options.reasoningEffort] - Reasoning effort (none/low/medium/high/xhigh)
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
const REASONING_MODEL_PATTERN = /^(o\d|gpt-5|reasoning)/i;

function isReasoningModel(model) {
  return typeof model === 'string' && REASONING_MODEL_PATTERN.test(model);
}

export async function queryOpenAI({ apiKey, model, system, user, timeout = 30000, maxTokens = 8192, reasoningEffort }) {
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

  const client = new OpenAI({ apiKey, timeout });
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
    if (reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }
  } else {
    payload.temperature = 0.3;
    payload.max_tokens = maxTokens;
    if (reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }
  }

  const completion = await client.chat.completions.create(payload);

  const message = completion.choices[0]?.message;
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

  if (completion._request_id) stats.requestId = completion._request_id;
  const responseHeaders = completion.headers || completion.response?.headers;
  if (responseHeaders) {
    const retryAfter = responseHeaders['retry-after'] || responseHeaders['x-ratelimit-reset-tokens'];
    if (retryAfter) stats.retryAfter = String(retryAfter);
  }

  return { text, stats };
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

export async function listModelsOpenAI(apiKey, timeout = 10000) {
  if (!apiKey) {
    throw new Error('OpenAI API key is required to list models.');
  }

  const client = new OpenAI({ apiKey, timeout });
  const response = await client.models.list();
  return (response.data || []).map((m) => m.id).filter(Boolean);
}
