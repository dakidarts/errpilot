/**
 * OpenAI LLM provider.
 * Uses the OpenAI API for cloud-based inference.
 */

import OpenAI from 'openai';

/**
 * Send a prompt to OpenAI and get a response.
 * @param {object} options
 * @param {string} options.apiKey - OpenAI API key
 * @param {string} options.model - Model name (e.g., 'gpt-4.1-mini')
 * @param {string} options.system - System prompt
 * @param {string} options.user - User message
 * @returns {Promise<string>} The LLM response text
 */
export async function queryOpenAI({ apiKey, model, system, user }) {
  if (!apiKey) {
    throw new Error(
      'OpenAI API key is required.\n' +
      'Set it via:\n' +
      '  • Environment variable: export OPENAI_API_KEY=sk-...\n' +
      '  • Config: errpilot config set openaiKey sk-...'
    );
  }

  const client = new OpenAI({ apiKey });

  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.3,
    max_tokens: 1024,
  });

  return completion.choices[0]?.message?.content || '';
}
