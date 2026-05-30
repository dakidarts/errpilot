from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .engine import analyze_error_detailed, analyze_fix_detailed

PROFILE_LIMITS = {
    "quick": 12,
    "standard": 50,
    "exhaustive": 0,
}


def _normalize_mode(value: str) -> str:
    return "fix" if str(value or "").strip().lower() == "fix" else "analyze"


def _normalize_environment(value: str) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"auto", "dev", "prod"}:
        return raw
    return "auto"


def _normalize_profile(value: str) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"quick", "standard", "exhaustive"}:
        return raw
    return "standard"


def infer_eval_environment(*, requested_environment: str = "auto", corpus: list[dict[str, Any]] | None = None) -> dict[str, str]:
    requested = _normalize_environment(requested_environment)
    if requested != "auto":
        return {"requested": requested, "resolved": requested, "reason": "explicit"}

    env_values = [
        os.getenv("NODE_ENV"),
        os.getenv("ENV"),
        os.getenv("APP_ENV"),
        os.getenv("RAILS_ENV"),
        os.getenv("DJANGO_ENV"),
        os.getenv("FLASK_ENV"),
        os.getenv("VERCEL_ENV"),
    ]
    normalized = [str(item).lower() for item in env_values if item]
    if any(item in {"prod", "production"} for item in normalized):
        return {"requested": "auto", "resolved": "prod", "reason": "environment-vars"}

    if os.getenv("KUBERNETES_SERVICE_HOST") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
        return {"requested": "auto", "resolved": "prod", "reason": "runtime-platform"}

    joined = "\n".join(
        f"{str((row or {}).get('input') or '')} {str((row or {}).get('error') or '')}"
        for row in (corpus or [])
    ).lower()
    if re.search(r"incident|outage|production|customer impact|sev[0-9]|pagerduty|sentry", joined):
        return {"requested": "auto", "resolved": "prod", "reason": "corpus-signals"}

    return {"requested": "auto", "resolved": "dev", "reason": "default-dev"}


def _safe_string_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        text = str(item or "").strip()
        if text:
            out.append(text)
    return out


def _parse_corpus_shape(parsed: Any) -> list[Any]:
    if isinstance(parsed, list):
        return parsed
    if isinstance(parsed, dict) and isinstance(parsed.get("cases"), list):
        return parsed["cases"]
    raise ValueError("Eval corpus must be a JSON array or an object with a cases array.")


def _normalize_case(item: Any, index: int) -> dict[str, Any]:
    row = item if isinstance(item, dict) else {}
    input_text = str(row.get("input") or row.get("error") or "").strip()
    if not input_text:
        raise ValueError(f"Eval corpus case #{index + 1} is missing input/error text.")
    min_score_raw = row.get("minScore")
    min_score = float(min_score_raw) if isinstance(min_score_raw, (int, float, str)) and str(min_score_raw).strip() else 0.75
    min_score = max(0.0, min(1.0, min_score))
    weight_raw = row.get("weight")
    weight = float(weight_raw) if isinstance(weight_raw, (int, float, str)) and str(weight_raw).strip() else 1.0
    weight = max(0.1, weight)
    return {
        "id": str(row.get("id") or f"case-{index + 1}"),
        "input": input_text,
        "expectContains": _safe_string_list(row.get("expectContains")),
        "expectNotContains": _safe_string_list(row.get("expectNotContains")),
        "minScore": min_score,
        "weight": weight,
    }


def load_corpus(corpus_file: str) -> list[dict[str, Any]]:
    try:
        parsed = json.loads(Path(corpus_file).read_text())
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON in corpus file: {corpus_file}") from exc
    rows = _parse_corpus_shape(parsed)
    return [_normalize_case(item, idx) for idx, item in enumerate(rows)]


def score_case(output: str, case: dict[str, Any]) -> dict[str, Any]:
    lower = str(output or "").lower()
    expect_contains = _safe_string_list(case.get("expectContains"))
    expect_not_contains = _safe_string_list(case.get("expectNotContains"))

    contains_hits: list[str] = []
    contains_misses: list[str] = []
    for token in expect_contains:
        key = str(token or "").lower().strip()
        if not key:
            continue
        if key in lower:
            contains_hits.append(token)
        else:
            contains_misses.append(token)

    unexpected_hits: list[str] = []
    avoided: list[str] = []
    for token in expect_not_contains:
        key = str(token or "").lower().strip()
        if not key:
            continue
        if key in lower:
            unexpected_hits.append(token)
        else:
            avoided.append(token)

    contains_score = (len(contains_hits) / len(expect_contains)) if expect_contains else 1.0
    not_contains_score = (len(avoided) / len(expect_not_contains)) if expect_not_contains else 1.0
    blended = (contains_score * 0.75) + (not_contains_score * 0.25)

    return {
        "score": round(blended, 4),
        "containsHits": contains_hits,
        "containsMisses": contains_misses,
        "unexpectedHits": unexpected_hits,
        "containsScore": round(contains_score, 4),
        "notContainsScore": round(not_contains_score, 4),
    }


def _trim_cases_for_profile(cases: list[dict[str, Any]], profile: str) -> list[dict[str, Any]]:
    limit = PROFILE_LIMITS.get(profile, PROFILE_LIMITS["standard"])
    if not limit:
        return list(cases)
    return list(cases[: max(0, limit)])


def _strip_control_options(options: dict[str, Any]) -> dict[str, Any]:
    blocked = {
        "mode",
        "profile",
        "environment",
        "env",
        "variant",
        "json",
        "persist",
        "out",
        "report",
        "list",
        "last",
        "timestamp",
        "limit",
    }
    return {key: value for key, value in dict(options or {}).items() if key not in blocked}


def _safe_report_id(ts: str | None = None) -> str:
    value = ts or datetime.now(timezone.utc).isoformat()
    return re.sub(r"[.:]", "-", str(value))


def _parse_report_timestamp(value: str | None = None) -> float:
    raw = str(value or "").strip()
    if not raw:
        return 0.0
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        safe_iso = re.match(
            r"^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z?$",
            raw,
        )
        if safe_iso:
            from calendar import timegm
            from datetime import datetime as _dt

            groups = safe_iso.groups()
            return float(
                timegm(
                    _dt(
                        int(groups[0]),
                        int(groups[1]),
                        int(groups[2]),
                        int(groups[3]),
                        int(groups[4]),
                        int(groups[5]),
                        int(groups[6]),
                    ).utctimetuple()
                )
            )
    except Exception:
        pass
    return 0.0


def resolve_reports_dir(root_dir: str | None = None) -> Path:
    base = Path(root_dir or os.getcwd()).resolve()
    return base / ".errpilot" / "eval-reports"


def parse_variant_spec(raw_value: str) -> dict[str, Any]:
    raw = str(raw_value or "").strip()
    if not raw:
        return {"name": "default", "options": {}}
    if "=" in raw:
        name_part, spec_part = raw.split("=", 1)
    else:
        name_part, spec_part = "", raw
    spec = str(spec_part or "").strip()
    if ":" in spec:
        provider, model = spec.split(":", 1)
    else:
        provider, model = spec, ""
    provider = provider.strip()
    model = model.strip()
    name = str(name_part or "").strip() or ":".join([part for part in [provider, model] if part]) or raw
    return {
        "name": name,
        "options": {
            **({"provider": provider} if provider else {}),
            **({"model": model} if model else {}),
        },
    }


def run_eval_bench(
    *,
    corpus_file: str,
    mode: str = "analyze",
    options: dict[str, Any] | None = None,
    variants: list[dict[str, Any]] | None = None,
    profile: str = "standard",
    environment: str = "auto",
    root_dir: str | None = None,
    persist: bool = True,
    report_file: str = "",
    analyze_fn: Callable[[str, dict[str, Any]], dict[str, Any]] = analyze_error_detailed,
    fix_fn: Callable[[str, dict[str, Any]], dict[str, Any]] = analyze_fix_detailed,
) -> dict[str, Any]:
    started = datetime.now(timezone.utc)
    normalized_mode = _normalize_mode(mode)
    normalized_profile = _normalize_profile(profile)
    all_cases = load_corpus(corpus_file)
    env_info = infer_eval_environment(requested_environment=environment, corpus=all_cases)
    cases = _trim_cases_for_profile(all_cases, normalized_profile)
    variant_rows = list(variants or []) or [{"name": "default", "options": {}}]
    base_options = _strip_control_options(options or {})
    variant_results: list[dict[str, Any]] = []

    for variant in variant_rows:
        variant_start = datetime.now(timezone.utc)
        runs: list[dict[str, Any]] = []
        for item in cases:
            merged_options = {**base_options, **dict((variant or {}).get("options") or {})}
            try:
                result = fix_fn(item["input"], merged_options) if normalized_mode == "fix" else analyze_fn(item["input"], merged_options)
            except Exception as exc:
                result = {"raw": "", "error": str(getattr(exc, "message", None) or exc)}
            scoring = score_case(str((result or {}).get("raw") or ""), item)
            score_value = float(scoring.get("score") or 0.0)
            min_score = float(item.get("minScore") or 0.75)
            runs.append(
                {
                    "id": item.get("id"),
                    "score": round(score_value, 3),
                    "minScore": min_score,
                    "pass": score_value >= min_score,
                    "weight": item.get("weight", 1.0),
                    "expected": item.get("expectContains") or [],
                    "expectedAbsent": item.get("expectNotContains") or [],
                    "hits": scoring.get("containsHits") or [],
                    "misses": scoring.get("containsMisses") or [],
                    "unexpectedHits": scoring.get("unexpectedHits") or [],
                }
            )

        total_weight = sum(float(run.get("weight") or 1.0) for run in runs) or 1.0
        weighted_score = sum(float(run.get("score") or 0.0) * float(run.get("weight") or 1.0) for run in runs) / total_weight
        pass_rate = (sum(1 for run in runs if run.get("pass")) / len(runs)) if runs else 0.0
        variant_results.append(
            {
                "name": str((variant or {}).get("name") or "variant"),
                "score": round(weighted_score, 3),
                "passRate": round(pass_rate, 3),
                "durationMs": int((datetime.now(timezone.utc) - variant_start).total_seconds() * 1000),
                "runs": runs,
            }
        )

    variant_results.sort(key=lambda item: (float(item.get("score") or 0.0), float(item.get("passRate") or 0.0)), reverse=True)
    finished = datetime.now(timezone.utc)
    report: dict[str, Any] = {
        "mode": normalized_mode,
        "profile": normalized_profile,
        "corpusFile": str(Path(corpus_file).resolve()),
        "corpusSize": len(all_cases),
        "executedCases": len(cases),
        "environment": env_info,
        "startedAt": started.isoformat(),
        "finishedAt": finished.isoformat(),
        "durationMs": int((finished - started).total_seconds() * 1000),
        "variants": variant_results,
        "winner": variant_results[0] if variant_results else None,
        "reportPath": "",
        "reportId": "",
    }

    if persist or report_file:
        report_id = _safe_report_id(started.isoformat())
        out_path = save_eval_report(report, root_dir=root_dir, report_id=report_id, out_file=report_file)
        report["reportPath"] = str(out_path)
        report["reportId"] = out_path.stem

    return report


def save_eval_report(report: dict[str, Any], *, root_dir: str | None = None, report_id: str = "", out_file: str = "") -> Path:
    report_name = report_id or _safe_report_id()
    file_path = Path(out_file).resolve() if out_file else (resolve_reports_dir(root_dir) / f"{report_name}.json")
    file_path.parent.mkdir(parents=True, exist_ok=True)
    file_path.write_text(f"{json.dumps(report, indent=2)}\n")
    return file_path


def list_eval_reports(*, root_dir: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
    reports_dir = resolve_reports_dir(root_dir)
    if not reports_dir.exists():
        return []
    rows: list[dict[str, Any]] = []
    for item in reports_dir.glob("*.json"):
        payload: dict[str, Any]
        try:
            payload = json.loads(item.read_text())
        except Exception:
            payload = {}
        rows.append(
            {
                "id": item.stem,
                "path": str(item),
                "mode": str(payload.get("mode") or "analyze"),
                "profile": str(payload.get("profile") or "standard"),
                "score": float(((payload.get("winner") or {}).get("score") or 0.0)),
                "passRate": float(((payload.get("winner") or {}).get("passRate") or 0.0)),
                "createdAt": str(payload.get("startedAt") or ""),
            }
        )
    rows.sort(
        key=lambda row: _parse_report_timestamp(row.get("createdAt") or row.get("id") or ""),
        reverse=True,
    )
    return rows[: max(1, int(limit or 20))]


def load_eval_report(*, root_dir: str | None = None, timestamp: str = "", last: bool = False) -> dict[str, Any]:
    reports = list_eval_reports(root_dir=root_dir, limit=200)
    if not reports:
        raise ValueError("No eval reports found. Run eval bench first.")

    target = reports[0]
    if not last and timestamp:
        lookup = str(timestamp or "").replace(".json", "")
        match = next((item for item in reports if item.get("id") == lookup), None)
        if not match:
            raise ValueError(f"Eval report not found for timestamp/id: {timestamp}")
        target = match

    try:
        payload = json.loads(Path(str(target.get("path") or "")).read_text())
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON in eval report: {target.get('path')}") from exc
    payload["reportPath"] = target.get("path")
    payload["reportId"] = target.get("id")
    return payload
