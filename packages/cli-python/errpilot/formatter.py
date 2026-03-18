from __future__ import annotations

from typing import Dict, Optional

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
}


def get_theme(theme: str) -> Dict[str, str]:
    return THEMES.get(theme, THEMES["neon"])


def render_output(text: str, theme: str = "neon") -> None:
    palette = get_theme(theme)
    console = Console()
    panel = Panel(Text(text, style=palette["primary"]), border_style=palette["accent"])
    console.print(panel)


def render_error(message: str, theme: str = "neon") -> None:
    palette = get_theme(theme)
    Console().print(f"[bold {palette['danger']}]✖ {message}[/]")

def render_banner(theme: str = "neon", version: str = "") -> None:
    palette = get_theme(theme)
    console = Console()
    art = [
        ".%%%%%%..%%%%%...%%%%%...%%%%%...%%%%%%..%%.......%%%%...%%%%%%.",
        ".%%......%%..%%..%%..%%..%%..%%....%%....%%......%%..%%....%%...",
        ".%%%%....%%%%%...%%%%%...%%%%%.....%%....%%......%%..%%....%%...",
        ".%%......%%..%%..%%..%%..%%........%%....%%......%%..%%....%%...",
        ".%%%%%%..%%..%%..%%..%%..%%......%%%%%%..%%%%%%...%%%%.....%%...",
        "................................................................",
    ]
    line = "─" * 64
    console.print(f"[{palette['muted']}]{line}[/]")
    for row in art:
        console.print(f"[{palette['primary']}]{row}[/]")
    console.print(f"[{palette['accent']}]  🚀 AI-powered CLI to explain errors and suggest fixes[/]")
    console.print(f"[{palette['success']}]  ✨ Most used: python app.py 2>&1 | errpilot[/]")
    console.print(f"[{palette['accent']}]  ERRPILOT — Stop Googling errors. Understand them instantly.[/]")
    suffix = f"v{version} • " if version else ""
    console.print(f"[{palette['muted']}]  {suffix}https://github.com/dakidarts/errpilot[/]")
    console.print(f"[{palette['muted']}]{line}[/]")


def format_stats(meta: dict) -> str:
    stats = meta.get("stats", {})
    provider = stats.get("provider")
    model = stats.get("model")
    usage = stats.get("usage", {})
    parts = []
    if provider or model:
        parts.append(f"Provider: {provider} {model}".strip())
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
        parts.append("Cache: hit")
    perf = stats.get("performance")
    if perf and perf.get("tokensPerSecond"):
        parts.append(f"Speed: {perf['tokensPerSecond']:.1f} tok/s")
    return "\n".join(parts)


def format_response(text: str, meta: dict, theme: str = "neon") -> str:
    out = text
    confidence = meta.get("analysisConfidence")
    suggestion = meta.get("searchSuggestion")
    if confidence and confidence.get("level") == "low" and suggestion:
        out += f"\n\n🔎 Next step: Try searching Stack Overflow with: \"{suggestion}\""
    stats = format_stats(meta)
    if stats:
        out += f"\n\n{stats}"
    return out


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
