/**
 * Google Gemini provider.
 */

function joinUrl(base, path) {
  const baseTrim = base.replace(/\/+$/g, '');
  const pathTrim = path.replace(/^\/+/g, '');
  return `${baseTrim}/${pathTrim}`;
}

export async function queryGoogle({ baseUrl, apiKey, model, system, user }) {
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

  const url = joinUrl(baseUrl, `/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: system }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: user }],
        },
      ],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 1024,
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Google API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}
