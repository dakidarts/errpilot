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
  try {
    const response = await fetch(`${host}/api/v1/models`, {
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
 * @returns {Promise<string[]>}
 */
export async function listLmStudioModels(host) {
  const response = await fetch(`${host}/api/v1/models`, {
    method: 'GET',
    signal: AbortSignal.timeout(5000),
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
 * @returns {Promise<string>} The LLM response text
 */
export async function queryLmStudio({ host, model, system, user }) {
  const response = await fetch(`${host}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
      max_tokens: 1024,
      stream: false,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`LM Studio API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '';
}
