from __future__ import annotations

from typing import Dict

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


def get_theme(theme: str, custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> Dict[str, str]:
    custom = custom_themes or {}
    if theme in custom:
        return custom[theme]
    if custom_only:
        return THEMES["neon"]
    return THEMES.get(theme, THEMES["neon"])


def get_available_themes(custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> list[str]:
    custom = custom_themes or {}
    if custom_only:
        return list(custom.keys())
    return list(custom.keys()) + [k for k in THEMES.keys() if k not in custom]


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
    theme: str = "neon",
    compact: bool = False,
    custom_themes: Dict[str, Dict[str, str]] | None = None,
    custom_only: bool = False,
    highlight: bool = True,
) -> None:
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


def render_error(message: str, theme: str = "neon", custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
    palette = get_theme(theme, custom_themes, custom_only)
    _console_for_color().print(f"[bold {palette['danger']}]✖ {message}[/]")

def render_banner(theme: str = "neon", version: str = "", custom_themes: Dict[str, Dict[str, str]] | None = None, custom_only: bool = False) -> None:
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


def format_stats(meta: dict) -> str:
    stats = meta.get("stats", {})
    provider = stats.get("provider")
    model = stats.get("model")
    usage = stats.get("usage", {})
    parts = []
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
        bits = []
        if req is not None:
            bits.append(f"req {req}")
        if res is not None:
            bits.append(f"res {res}")
        if total is not None:
            bits.append(f"total {total}")
        if bits:
            parts.append("Tokens: " + " • ".join(bits))
    cache = stats.get("cache")
    if cache and cache.get("hit"):
        saved = usage.get("totalTokens") if usage else None
        if saved is not None:
            parts.append(f"Cache: hit • saved {saved}")
        else:
            parts.append("Cache: hit")
    perf = stats.get("performance")
    if perf and perf.get("tokensPerSecond"):
        parts.append(f"Speed: {perf['tokensPerSecond']:.1f} tok/s")
    syntax_status = stats.get("syntaxCheckerStatus")
    if isinstance(syntax_status, str) and syntax_status.strip():
        parts.append(syntax_status.strip())
        syntax_target = stats.get("syntaxTargetFile")
        if isinstance(syntax_target, str) and syntax_target.strip():
            parts.append(f"Syntax target: {syntax_target.strip()}")
    return "\n".join(parts)


def parse_security_response(text: str) -> dict:
    keys = {
        "🛡️ Security Assessment:": "security_assessment",
        "🔍 Vulnerability Analysis:": "vulnerability_analysis",
        "💡 Defensive Fix:": "defensive_fix",
        "🧪 Validation Steps:": "validation_steps",
        "⚡ Security Best Practice:": "security_best_practice",
    }
    sections: dict[str, str] = {}
    current = None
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
    keys = {
        "🛡️ Security Fix Summary:": "security_fix_summary",
        "✅ Why this fix is secure:": "why_secure",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Security Validation:": "security_validation",
        "⚠️ Risk Notes:": "risk_notes",
    }
    sections: dict[str, str] = {}
    current = None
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


def format_security_badge(text: str, theme: str = "neon") -> str:
    palette = get_theme(theme)
    sections = parse_security_response(text)
    assessment = sections.get("security_assessment", "")
    severity = "Unknown"
    cwe = "None identified"
    confidence = "Unknown"
    for line in assessment.splitlines():
        if line.strip().startswith("Severity:"):
            severity = line.split(":", 1)[1].strip()
        elif line.strip().startswith("CWE:"):
            cwe = line.split(":", 1)[1].strip()
        elif line.strip().startswith("Confidence:"):
            confidence = line.split(":", 1)[1].strip()
    sev_color = palette["danger"] if severity in ("Critical", "High") else palette["accent"] if severity == "Medium" else palette["success"]
    from rich.text import Text as RichText
    badge = RichText()
    badge.append("🛡️ Security Assessment\n", style=f"bold {palette['danger']}")
    badge.append(f"Severity: {severity}\n", style=f"bold {sev_color}")
    badge.append(f"CWE: {cwe}\n", style=palette["primary"])
    badge.append(f"Confidence: {confidence}\n", style=palette["muted"])
    return str(badge)


def format_response(text: str, meta: dict, theme: str = "neon") -> str:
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
    debug = meta.get("debug") or {}
    if not debug:
        return ""
    req = debug.get("request") or {}
    parts = [
        f"Provider: {debug.get('provider')} {debug.get('model')}".strip(),
    ]
    if debug.get("baseUrl"):
        parts.append(f"Base URL: {debug.get('baseUrl')}")
    if "cacheHit" in debug:
        parts.append(f"Cache hit: {'yes' if debug.get('cacheHit') else 'no'}")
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
    return "\n".join([p for p in parts if p])


def parse_structured_response(text: str) -> dict:
    sections = {}
    current = None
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


def format_json_response(text: str, meta: dict | None = None) -> str:
    sections = parse_structured_response(text)
    payload = {
        "meta": meta or {},
        "sections": sections,
        "raw": text,
    }
    import json
    return json.dumps(payload, indent=2)


def format_fix_json_response(text: str, meta: dict | None = None) -> str:
    sections = parse_fix_response_sections(text)
    payload = {
        "meta": meta or {},
        "sections": sections,
        "raw": text,
    }
    import json
    return json.dumps(payload, indent=2)


def parse_fix_response_sections(text: str) -> dict:
    fix_keys = {
        "🛠 Fix Summary:": "fix_summary",
        "✅ Why this fix is safe:": "fix_safe",
        "📁 Patched Files:": "patched_files",
        "🧾 Diff:": "diff",
        "🧪 Tests:": "tests",
        "⚠️ Notes:": "notes",
    }
    sections: dict[str, str] = {}
    current = None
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
