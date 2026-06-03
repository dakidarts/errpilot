/**
 * LM Studio provider.
 * Communicates with a locally running LM Studio server.
 */

/**
 * Check if LM Studio is available.
 * @param {string} host - LM Studio host URL
 * @returns {Promise<boolean>}
 */
export async function isLmStudioAvailable(host) {
  const cleanHost = host.replace(/\/+$/, '');
  try {
    const response = await fetch(`${cleanHost}/api/v1/models`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * List available models from LM Studio.
 * @param {string} host
 * @param {number} [timeout=10000] - Request timeout in ms
 * @returns {Promise<string[]>}
 */
export async function listLmStudioModels(host, timeout = 10000) {
  const cleanHost = host.replace(/\/+$/, '');
  const response = await fetch(`${cleanHost}/api/v1/models`, {
    method: 'GET',
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`LM Studio API error (${response.status}): ${errorBody}`);
  }
  const data = await response.json();
  const list = Array.isArray(data.data) ? data.data.map(m => m.id).filter(Boolean) : [];
  return list;
}

/**
 * Send a prompt to LM Studio and get a response.
 * @param {object} options
 * @param {string} options.host - LM Studio host URL
 * @param {string} options.model - Model name
 * @param {string} options.system - System prompt
 * @param {string} options.user - User message
 * @param {number} [options.timeout=60000] - Request timeout in ms
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
export async function queryLmStudio({ host, model, system, user, timeout = 60000, maxTokens = 8192 }) {
  const startTime = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const cleanHost = host.replace(/\/+$/, '');
    const response = await fetch(`${cleanHost}/api/v1/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: user },
        ],
        temperature: 0.3,
        max_tokens: maxTokens,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`LM Studio API error (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    const durationMs = Date.now() - startTime;
    const text = data.choices?.[0]?.message?.content || '';

    const usage = data.usage || {};
    const promptTokens = (usage.prompt_tokens ?? usage.input_tokens) != null ? Number(usage.prompt_tokens ?? usage.input_tokens) : null;
    const completionTokens = (usage.completion_tokens ?? usage.output_tokens) != null ? Number(usage.completion_tokens ?? usage.output_tokens) : null;
    let totalTokens = usage.total_tokens != null ? Number(usage.total_tokens) : null;
    if (totalTokens == null && Number.isFinite(promptTokens) && Number.isFinite(completionTokens)) {
      totalTokens = promptTokens + completionTokens;
    }
    const durationSec = durationMs > 0 ? durationMs / 1000 : 0;
    const tokensPerSecond = Number.isFinite(completionTokens) && durationSec > 0 ? completionTokens / durationSec : null;

    const stats = {};
    if (Number.isFinite(promptTokens) || Number.isFinite(completionTokens) || Number.isFinite(totalTokens)) {
      stats.usage = {
        promptTokens: Number.isFinite(promptTokens) ? promptTokens : undefined,
        completionTokens: Number.isFinite(completionTokens) ? completionTokens : undefined,
        totalTokens: Number.isFinite(totalTokens) ? totalTokens : undefined,
      };
    }
    if (Number.isFinite(tokensPerSecond)) {
      stats.performance = {
        tokensPerSecond,
      };
    }

    return { text, stats };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function probeLmStudioDetail(host, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryLmStudio({ host, model, system: 'You are a health check.', user: 'Reply with OK.', timeout });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeLmStudio(host, model, timeout = 10000) {
  const result = await probeLmStudioDetail(host, model, timeout);
  return result.ok;
}
