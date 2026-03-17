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
    const response = await fetch(`${host}/api/tags`, {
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
 * @returns {Promise<string>} The LLM response text
 */
export async function queryOllama({ host, model, system, user }) {
  const response = await fetch(`${host}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      stream: false,
      options: {
        temperature: 0.3,
        num_predict: 1024,
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Ollama API error (${response.status}): ${errorBody}`);
  }

  const data = await response.json();
  return data.message?.content || '';
}
