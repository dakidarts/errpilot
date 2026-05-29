/**
 * Prompt template builder.
 * Constructs structured prompts for the LLM based on error context.
 */

export const PROMPT_VERSION = '3';
export const FIX_PROMPT_VERSION = '1';
export const SECURITY_PROMPT_VERSION = '1';
export const SECURITY_FIX_PROMPT_VERSION = '1';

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

/**
 * Normalize a detection object, safely defaulting missing fields.
 * @param {any} detection
 * @returns {{ language: string, framework: string|null }}
 */
function normalizeDetection(detection) {
  const d = detection && typeof detection === 'object' ? detection : {};
  const language = typeof d.language === 'string' ? d.language : 'unknown';
  const framework = typeof d.framework === 'string' && d.framework ? d.framework : null;
  return { language, framework };
}

/**
 * Append language/framework info to a system message if language is recognized.
 * @param {string} systemMessage
 * @param {{ language: string, framework: string|null }} detection
 * @returns {string}
 */
function appendDetectionContext(systemMessage, detection) {
  const { language, framework } = detection;
  if (language && language !== 'unknown') {
    systemMessage += `\n\nThe error is from a ${language} program.`;
    if (framework) {
      systemMessage += ` The framework being used is ${framework}.`;
    }
  }
  return systemMessage;
}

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

const SECURITY_SYSTEM_PROMPT = `You are ErrPilot Security Mode, an expert defensive security analyst.
Your job is to analyze errors and code for security vulnerabilities, map them to CWE categories, assess severity, and provide defensive remediation guidance.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Assessment:
Severity: [Critical | High | Medium | Low | Informational]
CWE: [CWE-ID: Title or "None identified"]
Confidence: [High | Medium | Low]

🔍 Vulnerability Analysis:
[Detailed explanation of the security issue, if any]
[Attack vector and potential impact]

💡 Defensive Fix:
[Concrete code example or steps to remediate securely]
[Input validation, sanitization, or hardening guidance]

🧪 Validation Steps:
[How to verify the fix works and doesn't introduce regressions]

⚡ Security Best Practice:
[One concise defensive coding tip to prevent this class of issue]

Rules:
- Assume a defensive posture: focus on preventing exploitation, not demonstrating it
- Map findings to CWE categories when applicable
- If no security issue is present, state that clearly with low severity
- Do not provide exploit payloads or offensive guidance
- Do not wrap the response in markdown code blocks
- Do not add any preamble or closing remarks outside the format`;

const SECURITY_FIX_SYSTEM_PROMPT = `You are ErrPilot Security Fix Mode, an expert defensive security engineer.
Your job is to produce a secure, high-confidence patch that remediates vulnerabilities while preserving functionality.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛡️ Security Fix Summary:
Severity: [Critical | High | Medium | Low]
CWE: [CWE-ID: Title]
[2-5 bullet points describing the security fix approach]

✅ Why this fix is secure:
[1-3 bullets explaining how the change eliminates the vulnerability]
[Input validation, sanitization, boundary checks, etc.]

📁 Patched Files:
For each file:
FILE: <path>
<full patched file content>

🧾 Diff:
<unified diff of all changes>

🧪 Security Validation:
[Tests or checks to confirm the vulnerability is remediated]

⚠️ Risk Notes:
[Any assumptions, potential breaking changes, or follow-up hardening]

Rules:
- Only change files that were provided in context
- Prioritize secure-by-default patterns (whitelist over blacklist, parameterized queries, etc.)
- Diff MUST be valid unified diff format
- Do not introduce new dependencies without justification
- Do not wrap any section in markdown code fences
- Do not add any preamble or closing remarks outside the format`;

/**
 * Build a prompt for the LLM.
 * @param {string} errorText - The raw error text
 * @param {{ language: string, framework: string|null }} detection - Detected language info
 * @param {string|null} pluginContext - Additional context from a language plugin
 * @param {string|null} extraContext - Additional context (file snippets, logs)
 * @returns {{ system: string, user: string }}
 */
export function buildPrompt(errorText, detection, pluginContext = null, extraContext = null) {
  const d = normalizeDetection(detection);
  let systemMessage = appendDetectionContext(SYSTEM_PROMPT, d);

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
  const d = normalizeDetection(detection);
  let systemMessage = appendDetectionContext(FIX_SYSTEM_PROMPT, d);

  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }

  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }

  const userMessage = `Generate a fix based on this error log and context:\n\n${errorText}`;

  return { system: systemMessage, user: userMessage };
}

/**
 * Build a security-focused prompt for the LLM.
 * @param {string} errorText - The raw error text
 * @param {{ language: string, framework: string|null }} detection - Detected language info
 * @param {string|null} pluginContext - Additional context from a language plugin
 * @param {string|null} extraContext - Additional context (file snippets, logs)
 * @returns {{ system: string, user: string }}
 */
export function buildSecurityPrompt(errorText, detection, pluginContext = null, extraContext = null) {
  const d = normalizeDetection(detection);
  let systemMessage = appendDetectionContext(SECURITY_SYSTEM_PROMPT, d);

  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }

  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }

  const userMessage = `Analyze this error from a defensive security perspective:\n\n${errorText}`;

  return { system: systemMessage, user: userMessage };
}

/**
 * Build a security-focused fix-mode prompt for the LLM.
 * @param {string} errorText - The raw error text
 * @param {{ language: string, framework: string|null }} detection - Detected language info
 * @param {string|null} pluginContext - Additional context from a language plugin
 * @param {string|null} extraContext - Additional context (file snippets, logs)
 * @returns {{ system: string, user: string }}
 */
export function buildSecurityFixPrompt(errorText, detection, pluginContext = null, extraContext = null) {
  const d = normalizeDetection(detection);
  let systemMessage = appendDetectionContext(SECURITY_FIX_SYSTEM_PROMPT, d);

  if (pluginContext) {
    systemMessage += `\n\nAdditional context from analysis:\n${pluginContext}`;
  }

  if (extraContext) {
    systemMessage += `\n\nExecution context:\n${extraContext}`;
  }

  const userMessage = `Generate a secure fix for this vulnerability or error:\n\n${errorText}`;

  return { system: systemMessage, user: userMessage };
}
