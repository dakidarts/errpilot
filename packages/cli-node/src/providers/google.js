/**
 * Google Gemini provider.
 */

function joinUrl(base, path) {
  const baseTrim = base.replace(/\/+$/g, '');
  const pathTrim = path.replace(/^\/+/g, '');
  return `${baseTrim}/${pathTrim}`;
}

export async function queryGoogle({ baseUrl, apiKey, model, system, user, timeout = 30000, maxTokens = 8192 }) {
  if (!baseUrl) {
    throw new Error('Google base URL is required.');
  }
  if (!apiKey) {
    throw new Error(
      'Google API key is required.\n' +
      'Set it via:\n' +
      '  • Environment variable: export GOOGLE_API_KEY=...\n' +
      '  • Config: errpilot config set googleKey ...'
    );
  }
  if (!model) {
    throw new Error('Google model is required. Set googleModel in config or --model.');
  }

  const url = joinUrl(baseUrl, `/v1beta/models/${encodeURIComponent(model)}:generateContent`);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        ...(system ? {
          system_instruction: {
            parts: [{ text: system }],
          }
        } : {}),
        contents: [
          {
            role: 'user',
            parts: [{ text: user }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: maxTokens,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Google API error (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

    const usage = data.usageMetadata || {};
    const promptTokens = Number(usage.promptTokenCount ?? 0) || null;
    const completionTokens = Number(usage.candidatesTokenCount ?? 0) || null;
    const totalTokens = Number(usage.totalTokenCount ?? 0) || (Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null);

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

export async function probeGoogleDetail(baseUrl, apiKey, model, timeout = 10000) {
  const start = Date.now();
  try {
    await queryGoogle({ baseUrl, apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout });
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: String(err.message || err) };
  }
}

export async function probeGoogle(baseUrl, apiKey, model, timeout = 10000) {
  const result = await probeGoogleDetail(baseUrl, apiKey, model, timeout);
  return result.ok;
}
