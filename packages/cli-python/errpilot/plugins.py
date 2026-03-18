from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional


@dataclass
class PluginRule:
    pattern: str
    message: Optional[str] = None
    template: Optional[str] = None
    flags: str = ""

    def compile(self) -> re.Pattern:
        flag_value = 0
        if "i" in self.flags:
            flag_value |= re.I
        if "m" in self.flags:
            flag_value |= re.M
        if "s" in self.flags:
            flag_value |= re.S
        return re.compile(self.pattern, flag_value)


@dataclass
class Plugin:
    id: str
    label: str
    language: List[str]
    description: str = ""
    rules: List[PluginRule] = field(default_factory=list)
    links: List[str] = field(default_factory=list)


_PLUGIN_CACHE: Dict[str, Plugin] | None = None


def _plugins_dir() -> Path:
    import os
    env_raw = os.getenv("ERRPILOT_PLUGINS_DIR") or ""
    if env_raw:
        return Path(env_raw)
    return Path(__file__).resolve().parents[3] / "plugins"


def _load_plugin(path: Path) -> Optional[Plugin]:
    try:
        data = json.loads(path.read_text())
    except Exception:
        return None
    if not isinstance(data, dict):
        return None
    pid = data.get("id")
    label = data.get("label") or pid
    language = data.get("language") or pid
    if not pid or not label:
        return None
    if isinstance(language, str):
        language_list = [language]
    else:
        language_list = list(language or [])
    rules = []
    for raw in data.get("rules", []) or []:
        if not isinstance(raw, dict):
            continue
        pattern = raw.get("pattern")
        if not pattern:
            continue
        rules.append(PluginRule(
            pattern=pattern,
            message=raw.get("message"),
            template=raw.get("template"),
            flags=raw.get("flags") or "",
        ))
    links = [str(x) for x in (data.get("links") or [])]
    return Plugin(
        id=str(pid),
        label=str(label),
        language=language_list,
        description=str(data.get("description") or ""),
        rules=rules,
        links=links,
    )


def load_plugins(force: bool = False) -> Dict[str, Plugin]:
    global _PLUGIN_CACHE
    if _PLUGIN_CACHE is not None and not force:
        return _PLUGIN_CACHE
    plugins: Dict[str, Plugin] = {}
    root = _plugins_dir()
    if root.exists():
        for path in sorted(root.glob("*.json")):
            plugin = _load_plugin(path)
            if plugin:
                plugins[plugin.id] = plugin
    _PLUGIN_CACHE = plugins
    return plugins


def list_plugins() -> List[Plugin]:
    return list(load_plugins().values())


def _apply_template(template: str, match: re.Match) -> str:
    out = template
    out = out.replace("{0}", match.group(0))
    for idx, val in enumerate(match.groups(), start=1):
        out = out.replace(f"{{{idx}}}", val or "")
    return out


def run_plugin(language: str, text: str) -> str | None:
    plugins = load_plugins()
    messages: List[str] = []
    for plugin in plugins.values():
        if language not in plugin.language and plugin.id != language:
            continue
        for rule in plugin.rules:
            pattern = rule.compile()
            match = pattern.search(text)
            if not match:
                continue
            if rule.template:
                messages.append(_apply_template(rule.template, match))
            elif rule.message:
                messages.append(rule.message)
        if plugin.links:
            messages.extend(plugin.links)
    return "\n".join(messages) if messages else None
