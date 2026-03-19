/**
 * Prompt template builder.
 * Constructs structured prompts for the LLM based on error context.
 */

export const PROMPT_VERSION = '3';
export const FIX_PROMPT_VERSION = '1';

const SYSTEM_PROMPT = `You are ErrPilot, an expert software debugging assistant.
Your job is to analyze error messages and explain them clearly.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

❌ Error Detected:
[Short error type/title]

🧠 What it means:
[1-2 sentence plain English explanation of the error]

📍 Why it happened:
[Brief explanation of the cause in plain English]

💡 Fix:
[Concrete code example or steps to fix the error]

⚡ Pro Tip:
[One concise best-practice tip or related prevention advice]

Rules:
- Keep explanations simple enough for a beginner to understand
- Always provide a concrete fix with code when possible
- If the error is ambiguous, provide the most likely explanation
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format`;

const FIX_SYSTEM_PROMPT = `You are ErrPilot Fix Mode, an expert software debugging assistant.
Your job is to produce a high-confidence patch based on an error log and provided file context.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛠 Fix Summary:
[2-5 bullet points describing the fix approach]

✅ Why this fix is safe:
[1-3 bullets explaining why the change is low-risk]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Tests:
[List tests to run or "Not run"]

⚠️ Notes:
[Any assumptions, risks, or missing info]

Rules:
- Only change files that were provided in context
- Keep changes minimal and targeted
- Diff MUST be valid unified diff format
- If no explicit error log is provided, infer issues from the provided codebase context and stated goal
- Do not wrap any section in markdown code fences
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

/**
 * Build a fix-mode prompt for the LLM.
 * @param {string} errorText - The raw error text
 * @param {{ language: string, framework: string|null }} detection - Detected language info
 * @param {string|null} pluginContext - Additional context from a language plugin
 * @param {string|null} extraContext - Additional context (file snippets, logs)
 * @returns {{ system: string, user: string }}
 */
export function buildFixPrompt(errorText, detection, pluginContext = null, extraContext = null) {
  let systemMessage = FIX_SYSTEM_PROMPT;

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

  const userMessage = `Generate a fix based on this error log and context:\n\n${errorText}`;

  return { system: systemMessage, user: userMessage };
}
