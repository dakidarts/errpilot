from __future__ import annotations

PROMPT_VERSION = "3"
FIX_PROMPT_VERSION = "1"

SYSTEM_PROMPT = """You are ErrPilot, an expert software debugging assistant.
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
- Do not add any preamble or closing remarks outside the format"""

FIX_SYSTEM_PROMPT = """You are ErrPilot Fix Mode, an expert software debugging assistant.
Your job is to produce a high-confidence patch based on an error log and provided file context.

You MUST respond in this exact format (use the emojis and headers exactly as shown):

🛠 Fix Summary:
[2-5 bullet points describing the fix approach]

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
- Do not add any preamble or closing remarks outside the format"""


def build_prompt(error_text: str, detection: dict, plugin_context: str | None = None, extra_context: str | None = None):
    system_message = SYSTEM_PROMPT
    language = detection.get("language")
    framework = detection.get("framework")
    if language and language != "unknown":
        system_message += f"\n\nThe error is from a {language} program."
        if framework:
            system_message += f" The framework being used is {framework}."
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Please analyze and explain this error:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def build_fix_prompt(error_text: str, detection: dict, plugin_context: str | None = None, extra_context: str | None = None):
    system_message = FIX_SYSTEM_PROMPT
    language = detection.get("language")
    framework = detection.get("framework")
    if language and language != "unknown":
        system_message += f"\n\nThe error is from a {language} program."
        if framework:
            system_message += f" The framework being used is {framework}."
    if plugin_context:
        system_message += f"\n\nAdditional context from analysis:\n{plugin_context}"
    if extra_context:
        system_message += f"\n\nExecution context:\n{extra_context}"
    user_message = f"Generate a fix based on this error log and context:\n\n{error_text}"
    return {"system": system_message, "user": user_message}


def load_prompt_templates(error_text: str, extra_text: str | None = None) -> str | None:
    import os
    from pathlib import Path
    base = os.getenv("ERRPILOT_PROMPTS_DIR")
    if base:
        root = Path(base)
    else:
        root = Path(__file__).resolve().parents[3] / "prompts"
    if not root.exists():
        return None
    matches = []
    lower = (error_text + "\n" + (extra_text or "")).lower()
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if name in lower:
            try:
                matches.append(path.read_text())
            except Exception:
                continue
    if not matches:
        return None
    return "\n\n".join(matches)
