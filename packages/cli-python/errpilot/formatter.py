from __future__ import annotations

import json
import locale
from typing import Dict, Optional

import os
from rich.console import Console
from rich.panel import Panel
from rich.text import Text

THEMES: Dict[str, Dict[str, str]] = {
    "neon": {
        "primary": "#00B3FF",
        "accent": "#FFB000",
        "success": "#2BD67B",
        "danger": "#FF4D4F",
        "muted": "#6B7280",
    },
    "mono": {
        "primary": "#E5E7EB",
        "accent": "#9CA3AF",
        "success": "#D1D5DB",
        "danger": "#F3F4F6",
        "muted": "#6B7280",
    },
    "ocean": {
        "primary": "#38BDF8",
        "accent": "#A3E635",
        "success": "#22C55E",
        "danger": "#F97316",
        "muted": "#94A3B8",
    },
    "terminal-green": {
        "primary": "#22C55E",
        "accent": "#16A34A",
        "success": "#4ADE80",
        "danger": "#F97316",
        "muted": "#65A30D",
    },
    "sunset": {
        "primary": "#F97316",
        "accent": "#F43F5E",
        "success": "#FDBA74",
        "danger": "#EF4444",
        "muted": "#A855F7",
    },
}

DEFAULT_THEME = "neon"

_number_locale: Optional[str] = None
try:
    _number_locale = locale.getlocale(locale.LC_NUMERIC)[0]
except Exception:
    pass


def _format_count(value: float) -> Optional[str]:
    if not isinstance(value, (int, float)):
        return None
    try:
        return f"{int(value):,}"
    except (ValueError, OverflowError):
        return None


def get_theme(theme: str, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> Dict[str, str]:
    custom = custom_themes or {}
    if theme in custom:
        return custom[theme]
    if custom_only:
        return custom.get(DEFAULT_THEME, THEMES[DEFAULT_THEME])
    return THEMES.get(theme, THEMES[DEFAULT_THEME])


def merge_themes(custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> Dict[str, Dict[str, str]]:
    custom = custom_themes or {}
    if custom_only and custom:
        return custom
    merged = dict(THEMES)
    merged.update(custom)
    return merged


def get_available_themes(custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> list[str]:
    return list(merge_themes(custom_themes, custom_only).keys())


def export_themes_json(custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> str:
    return json.dumps(merge_themes(custom_themes, custom_only), indent=2)


def _console_for_color() -> Console:
    if os.getenv("ERRPILOT_NO_COLOR") == "1":
        return Console(color_system=None, force_terminal=False)
    return Console()


def _is_code_line(line: str) -> bool:
    if line.startswith("  ") or line.startswith("\t"):
        return True
    stripped = line.strip()
    starters = (
        "result =", "const ", "let ", "var ", "def ", "class ", "return ",
        "if ", "for ", "while ", "import ", "from ", "fn ", "struct ",
        "impl ", "public ", "private ", "protected ", "#include", "using ",
        "package ", "func ", "try:", "except", "catch", "throw", "new ",
    )
    return stripped.startswith(starters)


def render_output(
    text: str,
    theme: str = DEFAULT_THEME,
    compact: bool = False,
    custom_themes: Dict[str, Dict[str, str]] | None = None,
    custom_only: bool = False,
    highlight: bool = True,
) -> None:
    if not text:
        return
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    lines = text.splitlines()
    styled = Text()
    for idx, line in enumerate(lines):
        style = palette["accent"] if highlight and _is_code_line(line) else palette["primary"]
        styled.append(line, style=style)
        if idx < len(lines) - 1:
            styled.append("\n")
    if compact:
        console.print(styled)
    else:
        panel = Panel(styled, border_style=palette["accent"])
        console.print(panel)


def render_error(message: str, theme: str = DEFAULT_THEME, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    console.print("", highlight=False)
    console.print(f"[bold {palette['danger']}]  ✖ Error: {message}[/]", highlight=False)
    console.print("", highlight=False)


def render_warning(message: str, theme: str = DEFAULT_THEME, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    console.print(f"[bold {palette['accent']}]  ⚠ {message}[/]", highlight=False)


def render_success(message: str, theme: str = DEFAULT_THEME, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    console.print(f"[bold {palette['success']}]  ✔ {message}[/]", highlight=False)


def render_banner(theme: str = DEFAULT_THEME, version: str = "", custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    art = [
        ".%%%%%%..%%%%%...%%%%%...%%%%%...%%%%%%..%%.......%%%%...%%%%%%.",
        ".%%......%%..%%..%%..%%..%%..%%....%%....%%......%%..%%....%%...",
        ".%%%%....%%%%%...%%%%%...%%%%%.....%%....%%......%%..%%....%%...",
        ".%%......%%..%%..%%..%%..%%........%%....%%......%%..%%....%%...",
        ".%%%%%%..%%..%%..%%..%%..%%......%%%%%%..%%%%%%...%%%%.....%%...",
        ".....................https://errpilot.com.......................",
    ]
    line = "─" * 64
    console.print("", highlight=False)
    console.print(f"[{palette['muted']}]{line}[/]", highlight=False)
    for row in art:
        console.print(f"[{palette['primary']}]{row}[/]", highlight=False)
    console.print(f"[{palette['accent']}]  ✧ Detect, explain, and fix runtime errors — automatically.[/]", highlight=False)
    console.print(f"[{palette['success']}]  ⚡︎Just Pilot It: python app.py 2>&1 | errpilot[/]", highlight=False)
    console.print(f"[{palette['accent']}]  ERRPILOT — Your Self-healing runtime incident responder.[/]", highlight=False)
    suffix = f"v{version} • " if version else ""
    console.print(f"[{palette['muted']}]  {suffix}https://github.com/dakidarts/errpilot[/]", highlight=False)
    console.print(f"[{palette['muted']}]{line}[/]", highlight=False)
    console.print("", highlight=False)


def _highlight_diff_line(line: str, palette: Dict[str, str]) -> str:
    if line.startswith("+++") or line.startswith("---") or line.startswith("@@"):
        return f"[{palette['accent']}]{line}[/]"
    if line.startswith("+") and not line.startswith("+++"):
        return f"[{palette['success']}]{line}[/]"
    if line.startswith("-") and not line.startswith("---"):
        return f"[{palette['danger']}]{line}[/]"
    return line


def format_stats(meta: dict) -> str:
    stats = meta.get("stats", {})
    if not stats or not isinstance(stats, dict):
        return ""
    provider = stats.get("provider")
    model = stats.get("model")
    usage = stats.get("usage", {}) or {}
    parts: list[str] = []
    if provider or model:
        parts.append(f"Provider: {provider} {model}".strip())
    provider_execution = stats.get("providerExecution") or {}
    if isinstance(provider_execution, dict):
        attempts = provider_execution.get("attempts") if isinstance(provider_execution.get("attempts"), list) else []
        if provider_execution.get("usedFallback"):
            chain = " -> ".join(
                [
                    ":".join([str(item.get("provider") or ""), str(item.get("model") or "")]).strip(":")
                    for item in attempts
                    if isinstance(item, dict)
                ]
            )
            parts.append(f"Fallback: yes{f' ({chain})' if chain else ''}")
        elif len(attempts) > 1:
            parts.append(f"Fallback: no (attempted {len(attempts)} providers)")
    if usage:
        req = usage.get("promptTokens")
        res = usage.get("completionTokens")
        total = usage.get("totalTokens")
        if total is None and isinstance(req, (int, float)) and isinstance(res, (int, float)):
            total = req + res
        bits: list[str] = []
        if req is not None:
            bits.append(f"req {_format_count(req) or req}")
        if res is not None:
            bits.append(f"res {_format_count(res) or res}")
        if total is not None:
            bits.append(f"total {_format_count(total) or total}")
        if bits:
            parts.append("Tokens: " + " • ".join(bits))
    cache = stats.get("cache") or {}
    if cache.get("hit"):
        saved = cache.get("tokensSaved")
        if saved is None:
            saved = usage.get("totalTokens") if usage else None
        if saved is not None:
            parts.append(f"Cache: hit • saved {saved}")
        else:
            parts.append("Cache: hit")
    perf = stats.get("performance") or {}
    if perf.get("tokensPerSecond"):
        speed = perf["tokensPerSecond"]
        display = f"{speed:.1f}" if speed >= 10 else f"{speed:.2f}"
        parts.append(f"Speed: {display} tok/s")
    syntax_status = stats.get("syntaxCheckerStatus")
    if isinstance(syntax_status, str) and syntax_status.strip():
        parts.append(syntax_status.strip())
        syntax_target = stats.get("syntaxTargetFile")
        if isinstance(syntax_target, str) and syntax_target.strip():
            parts.append(f"Syntax target: {syntax_target.strip()}")
    return "\n".join(parts)


def parse_structured_response(text: str) -> dict:
    if not text:
        return {}
    sections: dict[str, str] = {}
    current: str | None = None
    for line in text.splitlines():
        if line.startswith("❌"):
            sections["error_detected"] = line.replace("❌", "").strip()
            current = None
        elif line.startswith("🧠"):
            current = "what_happened"
            sections[current] = ""
        elif line.startswith("📍"):
            current = "why_happened"
            sections[current] = ""
        elif line.startswith("💡"):
            current = "how_to_fix"
            sections[current] = ""
        elif line.startswith("⚡"):
            current = "pro_tip"
            sections[current] = ""
        elif current:
            sections[current] += ("\n" if sections[current] else "") + line
    return sections


def parse_fix_response_sections(text: str) -> dict:
    if not text:
        return {}
    fix_keys = {
        "🛠 Fix Summary:": "fix_summary",
        "✅ Why this fix is safe:": "fix_safe",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Tests:": "tests",
        "⚠️ Notes:": "notes",
    }
    sections: dict[str, str] = {}
    current: str | None = None
    for line in text.splitlines():
        matched = False
        for prefix, key in fix_keys.items():
            if line.startswith(prefix):
                current = key
                sections[current] = line[len(prefix):].strip()
                matched = True
                break
        if not matched and current:
            if not sections[current]:
                sections[current] = line
            elif line.strip():
                sections[current] += "\n" + line
    return sections


def parse_security_response(text: str) -> dict:
    if not text:
        return {}
    keys = {
        "🛡️ Security Assessment:": "security_assessment",
        "🔍 Vulnerability Analysis:": "vulnerability_analysis",
        "💡 Defensive Fix:": "defensive_fix",
        "🧪 Validation Steps:": "validation_steps",
        "⚡ Security Best Practice:": "security_best_practice",
    }
    sections: dict[str, str] = {}
    current: str | None = None
    for line in text.splitlines():
        matched = False
        for prefix, key in keys.items():
            if line.startswith(prefix):
                current = key
                sections[current] = line[len(prefix):].strip()
                matched = True
                break
        if not matched and current:
            if not sections[current]:
                sections[current] = line
            elif line.strip():
                sections[current] += "\n" + line
    return sections


def parse_security_fix_response(text: str) -> dict:
    if not text:
        return {}
    keys = {
        "🛡️ Security Fix Summary:": "security_fix_summary",
        "✅ Why this fix is secure:": "why_secure",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Security Validation:": "security_validation",
        "⚠️ Risk Notes:": "risk_notes",
    }
    sections: dict[str, str] = {}
    current: str | None = None
    for line in text.splitlines():
        matched = False
        for prefix, key in keys.items():
            if line.startswith(prefix):
                current = key
                sections[current] = line[len(prefix):].strip()
                matched = True
                break
        if not matched and current:
            if not sections[current]:
                sections[current] = line
            elif line.strip():
                sections[current] += "\n" + line
    return sections


def format_security_badge(text: str, theme: str = DEFAULT_THEME, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> str:
    if not text:
        return ""
    palette = get_theme(theme, custom_themes, custom_only)
    sections = parse_security_response(text)
    assessment = sections.get("security_assessment", "")
    severity = "Unknown"
    cwe = "None identified"
    confidence = "Unknown"
    for line in assessment.splitlines():
        trimmed = line.strip()
        if trimmed.startswith("Severity:"):
            severity = trimmed.split(":", 1)[1].strip()
        elif trimmed.startswith("CWE:"):
            cwe = trimmed.split(":", 1)[1].strip()
        elif trimmed.startswith("Confidence:"):
            confidence = trimmed.split(":", 1)[1].strip()
    sev_color = palette["danger"] if severity in ("Critical", "High") else palette["accent"] if severity == "Medium" else palette["success"]
    badge = Text()
    badge.append("🛡️ Security Assessment\n", style=f"bold {palette['danger']}")
    badge.append(f"  Severity: {severity}\n", style=f"bold {sev_color}")
    badge.append(f"  CWE: {cwe}\n", style=palette["primary"])
    badge.append(f"  Confidence: {confidence}\n", style=palette["muted"])
    return str(badge)


def format_response(text: str, meta: dict, theme: str = DEFAULT_THEME) -> str:
    if not text:
        return ""
    out = text
    if meta.get("security"):
        badge = format_security_badge(text, theme)
        if badge:
            out = f"{badge}\n\n{text}"
    confidence = meta.get("analysisConfidence")
    suggestion = meta.get("searchSuggestion")
    if confidence and confidence.get("level") == "low" and suggestion:
        out += f"\n\n🔎 Next step: Try searching Stack Overflow with: \"{suggestion}\""
    stats = format_stats(meta)
    if stats:
        out += f"\n\n{stats}"
    return out


def format_debug(meta: dict) -> str:
    if not meta or not isinstance(meta, dict):
        return ""
    debug = meta.get("debug") or {}
    if not debug or not isinstance(debug, dict):
        return ""
    provider = debug.get("provider")
    model = debug.get("model")
    parts: list[str] = []
    label = " ".join(filter(None, [provider, model]))
    if label:
        parts.append(f"Provider: {label}")
    if debug.get("baseUrl"):
        parts.append(f"Base URL: {debug['baseUrl']}")
    if "cacheHit" in debug:
        parts.append(f"Cache hit: {'yes' if debug.get('cacheHit') else 'no'}")
    req = debug.get("request") or {}
    if req:
        attempts = req.get("attempts")
        timeout = req.get("timeout")
        duration = req.get("durationMs")
        retries = req.get("retries")
        if attempts is not None:
            parts.append(f"Attempts: {attempts}")
        if retries is not None:
            parts.append(f"Retries: {retries}")
        if timeout is not None:
            parts.append(f"Timeout: {timeout}s")
        if duration is not None:
            parts.append(f"Duration: {duration}ms")
    return "\n".join(parts)


def format_json_response(text: str, meta: dict | None = None) -> str:
    if not text:
        return json.dumps({"meta": meta or {}, "sections": {}, "raw": ""}, indent=2)
    sections = parse_structured_response(text)
    payload = {
        "meta": meta or {},
        "sections": sections,
        "raw": text,
    }
    return json.dumps(payload, indent=2)


def format_fix_json_response(text: str, meta: dict | None = None) -> str:
    if not text:
        return json.dumps({"meta": meta or {}, "sections": {}, "raw": ""}, indent=2)
    sections = parse_fix_response_sections(text)
    payload = {
        "meta": meta or {},
        "sections": sections,
        "raw": text,
    }
    return json.dumps(payload, indent=2)


def format_fix_response(
    text: str,
    theme: str = DEFAULT_THEME,
    compact: bool = False,
    custom_themes: Dict[str, Dict[str, str]] | None = None,
    custom_only: bool = False,
    highlight: bool = True,
    stats: dict | None = None,
) -> str:
    if not text:
        return ""
    palette = get_theme(theme, custom_themes, custom_only)
    console = _console_for_color()
    lines = text.splitlines()
    section_styles = {
        "🛠 Fix Summary:": f"bold {palette['primary']}",
        "✅ Why this fix is safe:": f"bold {palette['success']}",
        "📁 Patched Files:": f"bold {palette['success']}",
        "🧾 Diff:": f"bold {palette['accent']}",
        "🧪 Tests:": f"bold {palette['primary']}",
        "⚠️ Notes:": f"bold {palette['danger']}",
    }
    result = Text()
    if not compact:
        divider = "━" * 32
        result.append(f"{divider}\n", style=palette["muted"])
        result.append("🧰 ErrPilot Fix Mode\n", style=f"bold {palette['primary']}")
        result.append(f"{divider}\n", style=palette["muted"])
        result.append("\n")
    current_section: str | None = None
    fix_section_keys = {
        "🛠 Fix Summary:": "fix_summary",
        "✅ Why this fix is safe:": "fix_safe",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Tests:": "tests",
        "⚠️ Notes:": "notes",
    }
    for line in lines:
        styled = False
        for prefix, style in section_styles.items():
            if line.startswith(prefix):
                result.append(line + "\n", style=style)
                current_section = fix_section_keys.get(prefix)
                styled = True
                break
        if not styled:
            is_diff = current_section == "diff"
            is_patched = current_section == "patched_files"
            if is_diff:
                result.append(_highlight_diff_line(line, palette) + "\n")
            elif is_patched:
                if line.strip():
                    result.append(f"   {line.lstrip()}\n", style=palette["accent"])
                else:
                    result.append("\n")
            elif not line.strip():
                if not compact:
                    result.append("\n")
            else:
                result.append(line + "\n", style=palette["muted"])
    if stats:
        stats_text = format_stats({"stats": stats})
        if stats_text:
            result.append("\n" + stats_text + "\n")
    if not compact:
        hr = "─" * 60
        result.append("\n" + hr + "\n")
        result.append("  Powered by ErrPilot — https://github.com/dakidarts/errpilot\n", style=palette["muted"])
        result.append(hr + "\n")
        result.append("\n")
    return str(result)


def format_security_response(
    text: str,
    theme: str = DEFAULT_THEME,
    compact: bool = False,
    custom_themes: Dict[str, Dict[str, str]] | None = None,
    custom_only: bool = False,
    highlight: bool = True,
    stats: dict | None = None,
) -> str:
    if not text:
        return ""
    palette = get_theme(theme, custom_themes, custom_only)
    lines = text.splitlines()
    section_styles = {
        "🛡️ Security Assessment:": f"bold {palette['danger']}",
        "🔍 Vulnerability Analysis:": f"bold {palette['accent']}",
        "💡 Defensive Fix:": f"bold {palette['success']}",
        "🧪 Validation Steps:": f"bold {palette['primary']}",
        "⚡ Security Best Practice:": f"bold {palette['accent']}",
    }
    security_section_keys = {
        "🛡️ Security Assessment:": "security_assessment",
        "🔍 Vulnerability Analysis:": "vulnerability_analysis",
        "💡 Defensive Fix:": "defensive_fix",
        "🧪 Validation Steps:": "validation_steps",
        "⚡ Security Best Practice:": "security_best_practice",
    }
    result = Text()
    if not compact:
        badge_text = format_security_badge(text, theme, custom_themes, custom_only)
        if badge_text:
            result.append("\n")
            result.append_text(Text.from_ansi(badge_text) if "\x1b[" in badge_text else Text(badge_text))
            result.append("\n\n")
        header = next((l for l in lines if l.startswith("🛡️")), "🛡️ Security Assessment")
        top_line = "━" * max(27, len(header) + 2)
        result.append(f"{top_line}\n", style=palette["muted"])
        result.append(f"{header}\n", style=f"bold {palette['danger']}")
        result.append(f"{top_line}\n", style=palette["muted"])
        result.append("\n")
    else:
        header = next((l for l in lines if l.startswith("🛡️")), "🛡️ Security Assessment")
        result.append(f"{header}\n", style=f"bold {palette['danger']}")
    current_section: str | None = None
    for line in lines:
        if line == header:
            continue
        styled = False
        for prefix, style in section_styles.items():
            if line.startswith(prefix):
                result.append(line + "\n", style=style)
                current_section = security_section_keys.get(prefix)
                styled = True
                break
        if not styled:
            is_fix_section = current_section in ("defensive_fix", "validation_steps")
            if _is_code_line(line) or is_fix_section:
                if line.strip():
                    result.append(f"   {line.lstrip()}\n", style=palette["accent"])
                else:
                    result.append("\n")
            elif not line.strip():
                if not compact:
                    result.append("\n")
            else:
                result.append(line + "\n", style=palette["muted"])
    if stats:
        stats_text = format_stats({"stats": stats})
        if stats_text:
            result.append("\n" + stats_text + "\n")
    if not compact:
        hr = "─" * 60
        result.append("\n" + hr + "\n")
        result.append("  Powered by ErrPilot Security Mode — https://github.com/dakidarts/errpilot\n", style=palette["muted"])
        result.append(hr + "\n")
        result.append("\n")
    return str(result)


def format_security_fix_response(
    text: str,
    theme: str = DEFAULT_THEME,
    compact: bool = False,
    custom_themes: Dict[str, Dict[str, str]] | None = None,
    custom_only: bool = False,
    highlight: bool = True,
    stats: dict | None = None,
) -> str:
    if not text:
        return ""
    palette = get_theme(theme, custom_themes, custom_only)
    lines = text.splitlines()
    section_styles = {
        "🛡️ Security Fix Summary:": f"bold {palette['danger']}",
        "✅ Why this fix is secure:": f"bold {palette['success']}",
        "📁 Patched Files:": f"bold {palette['success']}",
        "🧾 Diff:": f"bold {palette['accent']}",
        "🧪 Security Validation:": f"bold {palette['primary']}",
        "⚠️ Risk Notes:": f"bold {palette['danger']}",
    }
    security_fix_section_keys = {
        "🛡️ Security Fix Summary:": "security_fix_summary",
        "✅ Why this fix is secure:": "why_secure",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Security Validation:": "security_validation",
        "⚠️ Risk Notes:": "risk_notes",
    }
    result = Text()
    if not compact:
        divider = "━" * 32
        result.append(f"{divider}\n", style=palette["muted"])
        result.append("🛡️ ErrPilot Security Fix Mode\n", style=f"bold {palette['danger']}")
        result.append(f"{divider}\n", style=palette["muted"])
        result.append("\n")
    current_section: str | None = None
    for line in lines:
        styled = False
        for prefix, style in section_styles.items():
            if line.startswith(prefix):
                result.append(line + "\n", style=style)
                current_section = security_fix_section_keys.get(prefix)
                styled = True
                break
        if not styled:
            is_diff = current_section == "diff"
            is_patched = current_section == "patched_files"
            if is_diff:
                result.append(_highlight_diff_line(line, palette) + "\n")
            elif is_patched:
                if line.strip():
                    result.append(f"   {line.lstrip()}\n", style=palette["accent"])
                else:
                    result.append("\n")
            elif not line.strip():
                if not compact:
                    result.append("\n")
            else:
                result.append(line + "\n", style=palette["muted"])
    if stats:
        stats_text = format_stats({"stats": stats})
        if stats_text:
            result.append("\n" + stats_text + "\n")
    if not compact:
        hr = "─" * 60
        result.append("\n" + hr + "\n")
        result.append("  Powered by ErrPilot Security Mode — https://github.com/dakidarts/errpilot\n", style=palette["muted"])
        result.append(hr + "\n")
        result.append("\n")
    return str(result)
