/**
 * Anthropic provider.
 */

export async function queryAnthropic({ baseUrl, apiKey, model, system, user, timeout = 30000, maxTokens = 8192 }) {
  if (!baseUrl) {
    throw new Error('Anthropic base URL is required.');
  }
  if (!apiKey) {
    throw new Error(
      'Anthropic API key is required.\n' +
      'Set it via:\n' +
      '  • Environment variable: export ANTHROPIC_API_KEY=sk-...\n' +
      '  • Config: errpilot config set anthropicKey sk-...'
    );
  }
  if (!model) {
    throw new Error('Anthropic model is required. Set anthropicModel in config or --model.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/g, '')}/v1/messages`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature: 0.3,
        ...(system ? { system } : {}),
        messages: [
          { role: 'user', content: user },
        ],
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      const retryAfter = response.headers.get('retry-after');
      const message = retryAfter
        ? `Anthropic API error (${response.status}): ${errorBody} (retry after ${retryAfter}s)`
        : `Anthropic API error (${response.status}): ${errorBody}`;
      throw new Error(message);
    }

    const data = await response.json();
    const contentBlocks = Array.isArray(data.content) ? data.content : [];
    const text = contentBlocks
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('');

    const usage = data.usage || {};
    const rawPrompt = usage.input_tokens;
    const rawCompletion = usage.output_tokens;
    const promptTokens = Number.isFinite(rawPrompt) ? rawPrompt : null;
    const completionTokens = Number.isFinite(rawCompletion) ? rawCompletion : null;
    const totalTokens = promptTokens != null && completionTokens != null ? promptTokens + completionTokens : null;

    const stats = {};
    if (promptTokens != null || completionTokens != null || totalTokens != null) {
      stats.usage = {
        promptTokens: promptTokens ?? undefined,
        completionTokens: completionTokens ?? undefined,
        totalTokens: totalTokens ?? undefined,
      };
    }

    const result = { text, stats };
    if (data.id) result.id = data.id;
    if (data.stop_reason) result.stopReason = data.stop_reason;
    return result;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function probeAnthropicDetail(baseUrl, apiKey, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryAnthropic({ baseUrl, apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeAnthropic(baseUrl, apiKey, model, timeout = 10000) {
  const result = await probeAnthropicDetail(baseUrl, apiKey, model, timeout);
  return result.ok;
}

/**
 * List available Anthropic models.
 * Anthropic doesn't have a public /models endpoint, so we return a curated list
 * of known models with probe-based validation.
 */
export async function listAnthropicModels(baseUrl, apiKey, timeout = 10000) {
  const knownModels = [
    'claude-opus-4-20250514',
    'claude-sonnet-4-20250514',
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
    'claude-3-opus-20240229',
    'claude-3-sonnet-20240229',
    'claude-3-haiku-20240307',
  ];

  const results = [];
  for (const model of knownModels) {
    const start = Date.now();
    try {
      await queryAnthropic({ baseUrl, apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout: Math.min(timeout, 5000), maxTokens: 16 });
      results.push({ id: model, ok: true, latencyMs: Date.now() - start });
    } catch {
      results.push({ id: model, ok: false, latencyMs: Date.now() - start });
    }
  }
  return results.filter((r) => r.ok).map((r) => r.id);
}
