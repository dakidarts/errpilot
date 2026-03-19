from __future__ import annotations

PROMPT_VERSION = "3"
FIX_PROMPT_VERSION = "1"

_PROMPT_CACHE: list[tuple[str, str]] | None = None
_PROMPT_META_CACHE: list[dict] | None = None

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


def _parse_frontmatter(content: str) -> tuple[dict, str]:
    trimmed = content.lstrip()
    if not trimmed.startswith("---"):
        return {}, content
    end_index = trimmed.find("\n---", 3)
    if end_index == -1:
        return {}, content
    raw_frontmatter = trimmed[3:end_index].strip()
    body = trimmed[end_index + 4 :].lstrip()
    meta: dict[str, str | list[str]] = {}
    current_key = ""
    for line in raw_frontmatter.splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            key = key.strip().lower()
            value = value.strip()
            current_key = key
            if key == "tags":
                if value.startswith("[") and value.endswith("]"):
                    inner = value[1:-1]
                    meta["tags"] = [t.strip() for t in inner.split(",") if t.strip()]
                elif value:
                    meta["tags"] = [t.strip() for t in value.split(",") if t.strip()]
                else:
                    meta["tags"] = []
            elif value:
                meta[key] = value
            continue
        if line.strip().startswith("-") and current_key == "tags":
            tag = line.strip()[1:].strip()
            tags = meta.get("tags") or []
            if isinstance(tags, list):
                tags.append(tag)
                meta["tags"] = tags
    return meta, body


def _summarize_body(body: str) -> str:
    for line in body.splitlines():
        text = line.strip()
        if text:
            return text[:140]
    return ""


def list_prompt_template_meta() -> list[dict]:
    global _PROMPT_META_CACHE
    if _PROMPT_META_CACHE is not None:
        return _PROMPT_META_CACHE
    items: list[dict] = []
    for name, content in _load_prompt_index():
        meta, body = _parse_frontmatter(content)
        tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
        items.append(
            {
                "name": name,
                "title": meta.get("title", ""),
                "tags": tags or [],
                "summary": _summarize_body(body),
            }
        )
    _PROMPT_META_CACHE = items
    return items


def get_prompt_template(name: str) -> dict | None:
    if not name:
        return None
    target = name.lower()
    for entry_name, content in _load_prompt_index():
        if entry_name == target:
            meta, body = _parse_frontmatter(content)
            tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
            return {
                "name": entry_name,
                "content": content,
                "meta": {**meta, "tags": tags},
                "summary": _summarize_body(body),
            }
    return None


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
