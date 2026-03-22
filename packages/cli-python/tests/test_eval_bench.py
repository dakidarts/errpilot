from __future__ import annotations

import json
from pathlib import Path

from errpilot.eval_bench import (
    run_eval_bench,
    parse_variant_spec,
    list_eval_reports,
    load_eval_report,
)


def test_parse_variant_spec_named_provider_model() -> None:
    parsed = parse_variant_spec("fast=openai:gpt-4.1-mini")
    assert parsed["name"] == "fast"
    assert parsed["options"]["provider"] == "openai"
    assert parsed["options"]["model"] == "gpt-4.1-mini"


def test_run_eval_bench_scores_and_picks_winner(tmp_path: Path) -> None:
    corpus = [
        {"id": "a", "input": "first", "expectContains": ["alpha"]},
        {"id": "b", "input": "second", "expectContains": ["beta"]},
    ]
    corpus_file = tmp_path / "corpus.json"
    corpus_file.write_text(json.dumps(corpus))

    def analyze_fn(input_text: str, options: dict) -> dict:
        if options.get("provider") == "good":
            return {"raw": "alpha beta"}
        return {"raw": "unknown"}

    report = run_eval_bench(
        corpus_file=str(corpus_file),
        mode="analyze",
        profile="standard",
        root_dir=str(tmp_path),
        persist=False,
        variants=[
            {"name": "good", "options": {"provider": "good"}},
            {"name": "bad", "options": {"provider": "bad"}},
        ],
        analyze_fn=analyze_fn,
    )
    assert report["corpusSize"] == 2
    assert report["executedCases"] == 2
    assert len(report["variants"]) == 2
    assert (report.get("winner") or {}).get("name") == "good"


def test_run_eval_bench_quick_profile_limits_executed_cases(tmp_path: Path) -> None:
    corpus = [{"id": f"case-{idx + 1}", "input": f"err-{idx + 1}", "expectContains": ["ok"]} for idx in range(20)]
    corpus_file = tmp_path / "corpus.json"
    corpus_file.write_text(json.dumps(corpus))

    report = run_eval_bench(
        corpus_file=str(corpus_file),
        mode="analyze",
        profile="quick",
        root_dir=str(tmp_path),
        persist=False,
        analyze_fn=lambda _input, _options: {"raw": "ok"},
    )
    assert report["corpusSize"] == 20
    assert report["executedCases"] == 12


def test_persisted_reports_can_be_listed_and_loaded(tmp_path: Path) -> None:
    corpus = [{"id": "one", "input": "boom", "expectContains": ["fix"]}]
    corpus_file = tmp_path / "corpus.json"
    corpus_file.write_text(json.dumps(corpus))

    report = run_eval_bench(
        corpus_file=str(corpus_file),
        mode="analyze",
        root_dir=str(tmp_path),
        persist=True,
        analyze_fn=lambda _input, _options: {"raw": "fix"},
    )
    assert report.get("reportPath")

    listed = list_eval_reports(root_dir=str(tmp_path), limit=5)
    assert listed

    loaded = load_eval_report(root_dir=str(tmp_path), timestamp=str(listed[0]["id"]))
    assert loaded["mode"] == "analyze"
    assert loaded["corpusSize"] == 1
