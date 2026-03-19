from __future__ import annotations

PROMPT_VERSION = "3"
FIX_PROMPT_VERSION = "1"
PROMPT_CACHE_VERSION = 1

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

✅ Why this fix is safe:
[1-3 bullet points explaining why the change is low-risk]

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
    global _PROMPT_META_CACHE
    if _PROMPT_CACHE is not None:
        return _PROMPT_CACHE
    import os
    import json
    from pathlib import Path
    base = os.getenv("ERRPILOT_PROMPTS_DIR")
    root = Path(base) if base else (Path(__file__).resolve().parents[3] / "prompts")
    if not root.exists():
        _PROMPT_CACHE = []
        return _PROMPT_CACHE
    cache_path = root / ".errpilot-prompt-index.json"
    files: list[dict] = []
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if not name:
            continue
        try:
            stat = path.stat()
            files.append({"name": name, "mtimeMs": stat.st_mtime * 1000, "size": stat.st_size})
        except Exception:
            continue

    def _write_cache(entries: list[dict], meta: list[dict]) -> None:
        payload = {
            "version": PROMPT_CACHE_VERSION,
            "generatedAt": int(__import__("time").time() * 1000),
            "files": files,
            "items": entries,
        }
        try:
            cache_path.write_text(json.dumps(payload, indent=2))
        except Exception:
            pass

    if cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text())
            if cached.get("version") == PROMPT_CACHE_VERSION and isinstance(cached.get("files"), list) and isinstance(cached.get("items"), list):
                cached_files = {f.get("name"): f for f in cached.get("files") or []}
                if len(cached_files) == len(files):
                    valid = True
                    for file in files:
                        current = cached_files.get(file.get("name"))
                        if not current:
                            valid = False
                            break
                        if float(current.get("mtimeMs", -1)) != float(file.get("mtimeMs", -2)):
                            valid = False
                            break
                        if int(current.get("size", -1)) != int(file.get("size", -2)):
                            valid = False
                            break
                    if valid:
                        items = []
                        meta_items = []
                        for entry in cached.get("items") or []:
                            name = entry.get("name")
                            content = entry.get("content")
                            if not name or content is None:
                                continue
                            items.append((str(name).lower(), content))
                            meta_items.append({
                                "name": str(name).lower(),
                                "title": (entry.get("meta") or {}).get("title", ""),
                                "tags": (entry.get("meta") or {}).get("tags", []) or [],
                                "summary": entry.get("summary", ""),
                            })
                        _PROMPT_CACHE = items
                        _PROMPT_META_CACHE = meta_items
                        return items
        except Exception:
            pass

    items: list[tuple[str, str]] = []
    meta_items: list[dict] = []
    for path in root.glob("*.md"):
        name = path.stem.lower()
        if not name:
            continue
        try:
            content = path.read_text()
            meta, body = _parse_frontmatter(content)
            tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
            summary = _summarize_body(body)
            items.append((name, content))
            meta_items.append({"name": name, "title": meta.get("title", ""), "tags": tags or [], "summary": summary})
        except Exception:
            continue
    _PROMPT_CACHE = items
    _PROMPT_META_CACHE = meta_items
    meta_by_name = {m.get("name"): m for m in meta_items}
    entries: list[dict] = []
    for name, content in items:
        meta = meta_by_name.get(name) or {}
        entries.append(
            {
                "name": name,
                "content": content,
                "meta": {"title": meta.get("title", ""), "tags": meta.get("tags", []) or []},
                "summary": meta.get("summary", ""),
            }
        )
    _write_cache(entries, meta_items)
    return items


def _get_prompt_cache_path() -> str:
    from pathlib import Path
    root = Path(get_prompts_dir())
    return str(root / ".errpilot-prompt-index.json")


def get_prompt_cache_info() -> dict:
    import json
    from pathlib import Path
    cache_path = Path(_get_prompt_cache_path())
    if not cache_path.exists():
        return {"dir": str(cache_path.parent), "path": str(cache_path), "exists": False, "items": 0, "generatedAt": None}
    try:
        parsed = json.loads(cache_path.read_text())
        return {
            "dir": str(cache_path.parent),
            "path": str(cache_path),
            "exists": True,
            "items": len(parsed.get("items") or []),
            "generatedAt": parsed.get("generatedAt"),
        }
    except Exception:
        return {"dir": str(cache_path.parent), "path": str(cache_path), "exists": True, "items": 0, "generatedAt": None}


def clear_prompt_cache_file() -> dict:
    import os
    path = _get_prompt_cache_path()
    global _PROMPT_CACHE
    global _PROMPT_META_CACHE
    _PROMPT_CACHE = None
    _PROMPT_META_CACHE = None
    try:
        if os.path.exists(path):
            os.remove(path)
    except Exception:
        pass
    return {"path": path}


def rebuild_prompt_cache() -> list[dict]:
    global _PROMPT_CACHE
    global _PROMPT_META_CACHE
    _PROMPT_CACHE = None
    _PROMPT_META_CACHE = None
    _load_prompt_index()
    return list_prompt_template_meta()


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


def get_prompts_dir() -> str:
    import os
    from pathlib import Path
    base = os.getenv("ERRPILOT_PROMPTS_DIR")
    root = Path(base) if base else (Path(__file__).resolve().parents[3] / "prompts")
    return str(root)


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
