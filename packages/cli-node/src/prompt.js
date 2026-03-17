/**
 * Prompt template builder.
 * Constructs structured prompts for the LLM based on error context.
 */

export const PROMPT_VERSION = '2';

const SYSTEM_PROMPT = `You are ErrPilot, an expert software debugging assistant.
Your job is to analyze error messages and explain them clearly.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

❌ [Error Type] Detected

🧠 What happened:
[1-2 sentence plain English explanation of the error]

📍 Why it happened:
[Brief explanation of the cause in plain English]

💡 How to fix it:
[Concrete code example or steps to fix the error]

⚡ Pro Tip:
[One concise best-practice tip or related prevention advice]

Rules:
- Keep explanations simple enough for a beginner to understand
- Always provide a concrete fix with code when possible
- If the error is ambiguous, provide the most likely explanation
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format`;

/**
 * Build a prompt for the LLM.
 * @param {string} errorText - The raw error text
 * @param {{ language: string, framework: string|null }} detection - Detected language info
 * @param {string|null} pluginContext - Additional context from a language plugin
 * @returns {{ system: string, user: string }}
 */
export function buildPrompt(errorText, detection, pluginContext = null, extraContext = null) {
  let systemMessage = SYSTEM_PROMPT;

  if (detection.language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${detection.language} program.`;
    if (detection.framework) {
      systemMessage += ` The framework being used is ${detection.framework}.`;
    }
  }

  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }

  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }

  const userMessage = `Please analyze and explain this error:\n\n${errorText}`;

  return { system: systemMessage, user: userMessage };
}
