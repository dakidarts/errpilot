/**
 * OpenAI-compatible provider (chat completions).
 */

function joinUrl(base, path) {
  const baseTrim = base.replace(/\/+$/g, '');
  const pathTrim = path.replace(/^\/+/g, '');
  return `${baseTrim}/${pathTrim}`;
}

export async function queryOpenAICompatible({ baseUrl, apiKey, model, system, user, headers = {} }) {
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
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      max_tokens: 1024,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}
