/**
 * OpenAI-compatible provider (chat completions).
 */

function joinUrl(base, path) {
  const baseTrim = base.replace(/\/+$/g, '');
  const pathTrim = path.replace(/^\/+/g, '');
  return `${baseTrim}/${pathTrim}`;
}

export async function queryOpenAICompatible({ baseUrl, apiKey, model, system, user, headers = {}, timeout = 30000, maxTokens = 8192, reasoningEffort }) {
  if (!baseUrl) {
    throw new Error('Base URL is required for this provider.');
  }
  if (!apiKey) {
    throw new Error('API key is required for this provider.');
  }
  if (!model) {
    throw new Error('Model is required for this provider.');
  }

  const url = joinUrl(baseUrl, '/chat/completions');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const payload = {
      model,
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      max_tokens: maxTokens,
    };

    if (reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }

    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      const retryAfter = response.headers.get('retry-after');
      const message = retryAfter
        ? `API error (${response.status}): ${errorBody} (retry after ${retryAfter}s)`
        : `API error (${response.status}): ${errorBody}`;
      throw new Error(message);
    }

    const data = await response.json();
    const text = data.choices?.[0]?.message?.content || '';

    const usage = data.usage || {};
    const promptTokens = Number.isFinite(Number(usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokens)) ? Number(usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokens) : null;
    const completionTokens = Number.isFinite(Number(usage.completion_tokens ?? usage.output_tokens ?? usage.completionTokens)) ? Number(usage.completion_tokens ?? usage.output_tokens ?? usage.completionTokens) : null;
    const totalTokens = Number.isFinite(Number(usage.total_tokens ?? usage.totalTokens))
      ? Number(usage.total_tokens ?? usage.totalTokens)
      : (Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null);

    const stats = {};
    if (Number.isFinite(promptTokens) || Number.isFinite(completionTokens) || Number.isFinite(totalTokens)) {
      stats.usage = {
        promptTokens: Number.isFinite(promptTokens) ? promptTokens : undefined,
        completionTokens: Number.isFinite(completionTokens) ? completionTokens : undefined,
        totalTokens: Number.isFinite(totalTokens) ? totalTokens : undefined,
      };
    }

    return { text, stats };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function probeOpenAICompatibleDetail(baseUrl, apiKey, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryOpenAICompatible({ baseUrl, apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeOpenAICompatible(baseUrl, apiKey, model, timeout = 10000) {
  const result = await probeOpenAICompatibleDetail(baseUrl, apiKey, model, timeout);
  return result.ok;
}

export async function listModelsOpenAICompatible(baseUrl, apiKey, timeout = 10000) {
  const url = joinUrl(baseUrl, '/models');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      const errorBody = await response.text();
      const retryAfter = response.headers.get('retry-after');
      const message = retryAfter
        ? `API error (${response.status}): ${errorBody} (retry after ${retryAfter}s)`
        : `API error (${response.status}): ${errorBody}`;
      throw new Error(message);
    }

    const data = await response.json();
    return (data.data || []).map((m) => m.id).filter(Boolean);
  } finally {
    clearTimeout(timeoutId);
  }
}
