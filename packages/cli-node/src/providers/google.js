/**
 * Google Gemini provider.
 */

function joinUrl(base, path) {
  const baseTrim = base.replace(/\/+$/g, '');
  const pathTrim = path.replace(/^\/+/g, '');
  return `${baseTrim}/${pathTrim}`;
}

function parseJsonSafe(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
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
      const parsed = parseJsonSafe(errorBody);
      const detail = parsed?.error?.message || parsed?.error?.status || errorBody;
      const retryAfter = response.headers.get('retry-after');
      const message = retryAfter
        ? `Google API error (${response.status}): ${detail} (retry after ${retryAfter}s)`
        : `Google API error (${response.status}): ${detail}`;
      throw new Error(message);
    }

    const data = await response.json();

    if (data.promptFeedback?.blockReason) {
      const reason = data.promptFeedback.blockReason;
      throw new Error(`Google blocked prompt: ${reason}${data.promptFeedback.blockReasonMessage ? ` - ${data.promptFeedback.blockReasonMessage}` : ''}`);
    }

    const candidate = data.candidates?.[0];
    if (!candidate?.content?.parts?.[0]?.text) {
      const finishReason = candidate?.finishReason || 'UNKNOWN';
      if (finishReason === 'SAFETY') {
        throw new Error('Google blocked response due to safety filters. Rephrase your prompt.');
      }
      if (finishReason === 'RECITATION') {
        throw new Error('Google blocked response due to recitation filter. Rephrase your prompt.');
      }
      throw new Error(`Google returned no text (finishReason: ${finishReason})`);
    }

    const text = candidate.content.parts[0].text;

    const usage = data.usageMetadata || {};
    const promptTokens = Number(usage.promptTokenCount) || 0;
    const completionTokens = Number(usage.candidatesTokenCount) || 0;
    const totalTokens = Number(usage.totalTokenCount) || (promptTokens + completionTokens);

    const stats = {};
    if (promptTokens || completionTokens || totalTokens) {
      stats.usage = {
        promptTokens,
        completionTokens,
        totalTokens,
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

/**
 * List available Google Gemini models.
 * Uses the /v1beta/models endpoint to discover available models.
 */
export async function listGoogleModels(baseUrl, apiKey, timeout = 10000) {
  const url = joinUrl(baseUrl, '/v1beta/models');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Google API error (${response.status}): ${errorBody}`);
    }

    const data = await response.json();
    const models = data.models || [];
    return models
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => m.name?.replace('models/', '') || m.displayName)
      .filter(Boolean);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * List available Google Gemini models with probe-based validation.
 * Falls back to curated list if API call fails.
 */
export async function listGoogleModelsValidated(baseUrl, apiKey, timeout = 10000) {
  try {
    const apiModels = await listGoogleModels(baseUrl, apiKey, timeout);
    if (apiModels.length > 0) {
      return apiModels;
    }
  } catch {
    // Fall through to curated list
  }

  const knownModels = [
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.0-flash-lite',
    'gemini-1.5-pro',
    'gemini-1.5-flash',
  ];

  const results = [];
  for (const model of knownModels) {
    const start = Date.now();
    try {
      await queryGoogle({ baseUrl, apiKey, model, system: 'You are a health check.', user: 'Reply with OK.', timeout: Math.min(timeout, 5000), maxTokens: 16 });
      results.push({ id: model, ok: true, latencyMs: Date.now() - start });
    } catch {
      results.push({ id: model, ok: false, latencyMs: Date.now() - start });
    }
  }
  return results.filter((r) => r.ok).map((r) => r.id);
}
