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
      throw new Error(`Anthropic API error (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || '';

    const usage = data.usage || {};
    const promptTokens = Number(usage.input_tokens ?? 0) || null;
    const completionTokens = Number(usage.output_tokens ?? 0) || null;
    const totalTokens = Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null;

    const stats = {};
    if (Number.isFinite(promptTokens) || Number.isFinite(completionTokens)) {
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
