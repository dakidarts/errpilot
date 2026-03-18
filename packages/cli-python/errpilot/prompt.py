from __future__ import annotations

PROMPT_VERSION = "3"
FIX_PROMPT_VERSION = "1"

_PROMPT_CACHE: list[tuple[str, str]] | None = None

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


def _load_prompt_index() -> list[tuple[str, str]]:
    global _PROMPT_CACHE
    if _PROMPT_CACHE is not None:
        return _PROMPT_CACHE
    import os
    from pathlib import Path
    base = os.getenv("ERRPILOT_PROMPTS_DIR")
    root = Path(base) if base else (Path(__file__).resolve().parents[3] / "prompts")
    if not root.exists():
        _PROMPT_CACHE = []
        return _PROMPT_CACHE
    items: list[tuple[str, str]] = []
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if not name:
            continue
        try:
            items.append((name, path.read_text()))
        except Exception:
            continue
    _PROMPT_CACHE = items
    return items


def list_prompt_templates() -> list[str]:
    return [name for name, _ in _load_prompt_index()]


def load_prompt_templates(error_text: str, extra_text: str | None = None, prompt_name: str | None = None) -> str | None:
    import os
    from pathlib import Path
    matches = []
    lower = (error_text + "\n" + (extra_text or "")).lower()
    index = _load_prompt_index()
    if prompt_name:
        forced = next((content for name, content in index if name == prompt_name.lower()), None)
        if forced:
            matches.append(forced)
    for name, content in index:
        if prompt_name and name == prompt_name.lower():
            continue
        if name in lower:
            matches.append(content)
    if not matches:
        return None
    return "\n\n".join(matches)
