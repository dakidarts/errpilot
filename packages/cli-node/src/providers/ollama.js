/**
 * Ollama LLM provider.
 * Communicates with a locally running Ollama instance.
 */

/**
 * Check if Ollama is available.
 * @param {string} host - Ollama host URL
 * @returns {Promise<boolean>}
 */
export async function isOllamaAvailable(host) {
  try {
    const cleanHost = host.replace(/\/+$/, '');
    const response = await fetch(`${cleanHost}/api/tags`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Send a prompt to Ollama and get a response.
 * @param {object} options
 * @param {string} options.host - Ollama host URL
 * @param {string} options.model - Model name
 * @param {string} options.system - System prompt
 * @param {string} options.user - User message
 * @param {number} [options.timeout=60000] - Request timeout in ms
 * @returns {Promise<{ text: string, stats?: object }>} The LLM response payload
 */
export async function queryOllama({ host, model, system, user, timeout = 60000, maxTokens = 8192 }) {
  const startTime = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const cleanHost = host.replace(/\/+$/, '');
    const response = await fetch(`${cleanHost}/api/chat`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: user },
        ],
        stream: false,
        options: {
          temperature: 0.3,
          num_predict: maxTokens,
        },
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Ollama API error (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    const durationMs = Date.now() - startTime;
    if (data.error) {
      throw new Error(`Ollama returned error: ${data.error}`);
    }

    const text = data.message?.content ?? '';

    const promptTokens = Number(data.prompt_eval_count ?? 0) || null;
    const completionTokens = Number(data.eval_count ?? 0) || null;
    const totalTokens = Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null;
    const promptDurationNs = Number(data.prompt_eval_duration ?? 0) || 0;
    const evalDurationNs = Number(data.eval_duration ?? 0) || 0;
    const durationSec = (promptDurationNs + evalDurationNs) > 0
      ? (promptDurationNs + evalDurationNs) / 1e9
      : durationMs / 1000;
    const tokensPerSecond = Number.isFinite(totalTokens) && durationSec > 0
      ? totalTokens / durationSec
      : null;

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

export async function probeOllamaDetail(host, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryOllama({ host, model, system: 'You are a health check.', user: 'Reply with OK.', timeout });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeOllama(host, model, timeout = 10000) {
  const result = await probeOllamaDetail(host, model, timeout);
  return result.ok;
}

/**
 * List available models from Ollama.
 * @param {string} host
 * @param {number} [timeout=10000] - Request timeout in ms
 * @returns {Promise<string[]>}
 */
export async function listOllamaModels(host, timeout = 10000) {
  const cleanHost = host.replace(/\/+$/, '');
  const response = await fetch(`${cleanHost}/api/tags`, {
    method: 'GET',
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Ollama API error (${response.status}): ${errorBody}`);
  }
  const data = await response.json();
  if (data.error) {
    throw new Error(`Ollama returned error: ${data.error}`);
  }
  const list = Array.isArray(data.models) ? data.models.map(m => m.name).filter(Boolean) : [];
  return list;
}

