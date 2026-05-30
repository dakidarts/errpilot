from __future__ import annotations

import time
from datetime import datetime, timezone
import re
from typing import Any, Callable, Dict, List, Optional

__all__ = [
    "build_diff_intelligence",
    "format_diff_intelligence_report",
    "stream_diff_commentary",
]


def _to_int(value: Any, fallback: int = 0) -> int:
    try:
        num = int(float(value))
        return num
    except Exception:
        return int(fallback)


def _parse_hunk_start_line(header: str) -> int:
    match = re.search(r"\+(\d+)(?:,\d+)?", str(header or ""))
    return _to_int(match.group(1), 1) if match else 1


def _parse_hunks(diff_body: str) -> List[Dict[str, Any]]:
    lines = str(diff_body or "").splitlines()
    hunks: List[Dict[str, Any]] = []
    current_file = "unknown"
    current: Dict[str, Any] | None = None
    for line in lines:
        if line.startswith("+++ b/"):
            current_file = line[6:].strip() or current_file
            continue
        if line.startswith("@@"):
            if current:
                hunks.append(current)
            current = {
                "filePath": current_file,
                "header": line,
                "startLine": _parse_hunk_start_line(line),
                "added": 0,
                "removed": 0,
                "lines": [],
            }
            continue
        if not current:
            continue
        current["lines"].append(line)
        if line.startswith("+") and not line.startswith("+++"):
            current["added"] += 1
        if line.startswith("-") and not line.startswith("---"):
            current["removed"] += 1
    if current:
        hunks.append(current)
    return hunks


def _collect_signals(hunk: Dict[str, Any]) -> List[str]:
    body = "\n".join([str(line) for line in (hunk.get("lines") or [])]).lower()
    total = _to_int(hunk.get("added"), 0) + _to_int(hunk.get("removed"), 0)
    signals: List[str] = []
    if total > 80:
        signals.append("very-large-change")
    elif total > 40:
        signals.append("large-change")
    if re.search(r"(auth|token|password|secret|permission|role|policy|crypto|ssl|tls|oauth|jwt|apikey)", body):
        signals.append("security-surface")
    if re.search(r"(delete|drop|truncate|rm\s+-rf|migration|schema|destroy|removefromdb)", body):
        signals.append("destructive-data-op")
    if re.search(r"(try\s*\{|catch\s*\(|throw\s+new|panic\(|raise\s+[a-z_]+)", body):
        signals.append("error-path-change")
    if re.search(r"(process\.env|dotenv|config|feature[_-]?flag|timeout|retry|fallback|circuit)", body):
        signals.append("runtime-behavior-change")
    if re.search(r"(test\(|describe\(|assert|expect\(|pytest|unittest|jest|vitest)", body):
        signals.append("test-coverage-change")
    return signals


def _score_risk(hunk: Dict[str, Any], signals: List[str]) -> int:
    score = 0
    if "very-large-change" in signals:
        score += 4
    elif "large-change" in signals:
        score += 2
    if "security-surface" in signals:
        score += 3
    if "destructive-data-op" in signals:
        score += 3
    if "error-path-change" in signals:
        score += 1
    if "runtime-behavior-change" in signals:
        score += 1
    if "test-coverage-change" in signals:
        score -= 1
    if _to_int(hunk.get("added"), 0) == 0 and _to_int(hunk.get("removed"), 0) > 25:
        score += 1
    return score


def _risk_from_score(score: int) -> str:
    if score >= 6:
        return "high"
    if score >= 3:
        return "medium"
    return "low"


def _summary_from_signals(signals: List[str]) -> str:
    if not signals:
        return "No high-sensitivity signals detected."
    labels: List[str] = []
    if "security-surface" in signals:
        labels.append("security-sensitive changes")
    if "destructive-data-op" in signals:
        labels.append("data-destructive operations")
    if "runtime-behavior-change" in signals:
        labels.append("runtime behavior changes")
    if "error-path-change" in signals:
        labels.append("error path handling changes")
    if "large-change" in signals or "very-large-change" in signals:
        labels.append("large diff surface area")
    if not labels:
        return "Detected signal-bearing modifications."
    return ", ".join(labels)


def build_diff_intelligence(diff_body: str) -> Dict[str, Any]:
    parsed = _parse_hunks(diff_body)
    hunks: List[Dict[str, Any]] = []
    by_file: Dict[str, Dict[str, int]] = {}
    total_added = 0
    total_removed = 0
    total_risk_score = 0
    for idx, hunk in enumerate(parsed, start=1):
        signals = _collect_signals(hunk)
        score = _score_risk(hunk, signals)
        risk = _risk_from_score(score)
        summary = _summary_from_signals(signals)
        added = _to_int(hunk.get("added"), 0)
        removed = _to_int(hunk.get("removed"), 0)
        start_line = _to_int(hunk.get("startLine"), 1)
        item = {
            "index": idx,
            "filePath": hunk.get("filePath") or "unknown",
            "header": hunk.get("header") or "",
            "startLine": start_line,
            "added": added,
            "removed": removed,
            "totalChanges": added + removed,
            "risk": risk,
            "score": score,
            "signals": signals,
            "summary": summary,
            "commentary": (
                f"Hunk {idx} in {(hunk.get('filePath') or 'unknown')}:{start_line} | "
                f"Changes: +{added} / -{removed} (score {score}) | "
                f"Risk: {risk} | "
                + (
                    f"Hotspot: {summary}. Validate with targeted tests and rollback readiness."
                    if risk == "high"
                    else (
                        f"Moderate hotspot: {summary}. Run regression checks around this path."
                        if risk == "medium"
                        else f"Low-risk hunk: {summary}"
                    )
                )
            ),
            "preview": "\n".join([str(line) for line in (hunk.get("lines") or [])[:12]]),
            # Backward-compatible aliases used by existing renderers.
            "file": hunk.get("filePath") or "unknown",
            "line": start_line,
        }
        hunks.append(item)
        total_added += added
        total_removed += removed
        total_risk_score += score
        bucket = by_file.get(item["filePath"]) or {
            "totalHunks": 0,
            "highRisk": 0,
            "mediumRisk": 0,
            "lowRisk": 0,
            "added": 0,
            "removed": 0,
        }
        bucket["totalHunks"] += 1
        bucket["added"] += added
        bucket["removed"] += removed
        if risk == "high":
            bucket["highRisk"] += 1
        elif risk == "medium":
            bucket["mediumRisk"] += 1
        else:
            bucket["lowRisk"] += 1
        by_file[item["filePath"]] = bucket

    hotspots = [item for item in hunks if item.get("risk") != "low"]
    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summary": {
            "totalHunks": len(hunks),
            "highRisk": sum(1 for item in hunks if item.get("risk") == "high"),
            "mediumRisk": sum(1 for item in hunks if item.get("risk") == "medium"),
            "lowRisk": sum(1 for item in hunks if item.get("risk") == "low"),
            "hotspots": len(hotspots),
            "filesChanged": len(by_file),
            "totalAdded": total_added,
            "totalRemoved": total_removed,
            "totalRiskScore": total_risk_score,
        },
        "hunks": hunks,
        "hotspots": hotspots,
        "byFile": by_file,
    }


def format_diff_intelligence_report(payload: Dict[str, Any], top: int = 8, risk: str = "all") -> str:
    intel = payload or build_diff_intelligence("")
    summary = intel.get("summary") or {}
    top_n = max(1, _to_int(top, 8))
    risk_key = str(risk or "all").strip().lower()
    if risk_key not in {"all", "high", "medium", "low"}:
        risk_key = "all"
    rows = list(intel.get("hunks") or [])
    if risk_key != "all":
        rows = [item for item in rows if str(item.get("risk") or "low") == risk_key]
    rows.sort(key=lambda item: _to_int(item.get("score"), 0), reverse=True)
    rows = rows[:top_n]

    lines = [
        "Diff Intelligence Snapshot",
        f"Generated: {intel.get('generatedAt') or datetime.now(timezone.utc).isoformat()}",
        (
            f"Summary: hunks={summary.get('totalHunks', 0)}, high={summary.get('highRisk', 0)}, "
            f"medium={summary.get('mediumRisk', 0)}, low={summary.get('lowRisk', 0)}, "
            f"files={summary.get('filesChanged', 0)}, +{summary.get('totalAdded', 0)}/-{summary.get('totalRemoved', 0)}"
        ),
        "",
        "Hotspots:",
    ]
    if not rows:
        lines.append("- none")
    else:
        for idx, row in enumerate(rows, start=1):
            lines.append(
                f"{idx}. [{row.get('risk', 'low')}] {row.get('filePath') or 'unknown'}:{row.get('startLine') or 1} "
                f"+{row.get('added', 0)}/-{row.get('removed', 0)} score={row.get('score', 0)}"
            )
            lines.append(f"   {row.get('summary') or row.get('commentary') or ''}")
    return "\n".join(lines)


def stream_diff_commentary(
    diff_body: str,
    on_chunk: Optional[Callable[[str], None]] = None,
    delay_ms: int = 35,
) -> List[Dict[str, Any]]:
    """Stream hunk commentary and risk hotspots for live diff intelligence.

    Matches the Node.js streamDiffCommentary behaviour: iterates hunks,
    emits commentary via *on_chunk* and optionally sleeps *delay_ms*
    between chunks to simulate streaming output.
    """
    hunks = _parse_hunks(diff_body)
    results: List[Dict[str, Any]] = []

    for hunk in hunks:
        signals = _collect_signals(hunk)
        score = _score_risk(hunk, signals)
        risk = _risk_from_score(score)

        commentary_parts: List[str] = []
        if "security-surface" in signals:
            commentary_parts.append("Security-sensitive changes detected")
        if "destructive-data-op" in signals:
            commentary_parts.append("Destructive data operation")
        if "large-change" in signals or "very-large-change" in signals:
            commentary_parts.append("Large change volume")
        if "error-path-change" in signals:
            commentary_parts.append("Error handling modified")
        if "runtime-behavior-change" in signals:
            commentary_parts.append("Runtime behavior changed")
        if "test-coverage-change" in signals:
            commentary_parts.append("Test coverage affected")

        commentary = "; ".join(commentary_parts) if commentary_parts else "Standard changes"

        result = {
            "filePath": hunk.get("filePath", "unknown"),
            "header": hunk.get("header", ""),
            "startLine": hunk.get("startLine", 1),
            "added": hunk.get("added", 0),
            "removed": hunk.get("removed", 0),
            "risk": risk,
            "score": score,
            "signals": signals,
            "commentary": commentary,
        }
        results.append(result)

        if callable(on_chunk):
            on_chunk(
                f"[{risk.upper()}] {hunk.get('filePath', 'unknown')}:{hunk.get('startLine', 1)} "
                f"+{hunk.get('added', 0)}/-{hunk.get('removed', 0)} — {commentary}"
            )
            if delay_ms > 0:
                time.sleep(delay_ms / 1000)

    return results
