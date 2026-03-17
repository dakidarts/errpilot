/**
 * Anthropic provider.
 */

export async function queryAnthropic({ baseUrl, apiKey, model, system, user }) {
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

  const response = await fetch(`${baseUrl.replace(/\/+$/g, '')}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      temperature: 0.3,
      system,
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
}
