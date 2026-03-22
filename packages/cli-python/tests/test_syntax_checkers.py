from __future__ import annotations

from pathlib import Path

from errpilot.syntax_checkers import (
    build_syntax_checker_status_line,
    build_syntax_diagnostics_context,
    collect_syntax_diagnostics,
)


def test_collect_syntax_diagnostics_uses_node_for_javascript(tmp_path: Path) -> None:
    file_path = tmp_path / "broken.js"
    file_path.write_text('function demo() {\n  console.log("x"\n}\n')

    diagnostics = collect_syntax_diagnostics(
        f"{file_path}:2:1",
        cwd=str(tmp_path),
        language_hint="javascript",
    )

    assert diagnostics.get("language") == "javascript"
    assert diagnostics.get("file_path") == str(file_path)
    assert "Syntax checkers:" in str(diagnostics.get("checker_status") or "")
    runs = diagnostics.get("runs") or []
    assert any("node" in str(item.get("command") or "") for item in runs)


def test_status_line_aggregates_checkers() -> None:
    status = build_syntax_checker_status_line(
        issues=[
            {"source": "tsc", "message": "a", "line": 1, "column": 1},
            {"source": "tsc", "message": "b", "line": 2, "column": 1},
            {"source": "node", "message": "c", "line": 3, "column": 1},
        ]
    )
    assert "tsc (2)" in status
    assert "node" in status


def test_collect_syntax_diagnostics_no_file() -> None:
    diagnostics = collect_syntax_diagnostics(
        "SyntaxError: unexpected token without path",
        cwd=str(Path.cwd()),
        language_hint="javascript",
    )
    assert diagnostics.get("reason") == "no-file"
    assert diagnostics.get("issues") == []


def test_build_syntax_diagnostics_context() -> None:
    context = build_syntax_diagnostics_context(
        {
            "checker_status": "Syntax checkers: tsc",
            "file_path": "/tmp/example.ts",
            "issues": [
                {"line": 4, "column": 2, "source": "tsc", "code": "TS1005", "message": "';' expected"},
            ],
        }
    )
    assert "ErrPilot syntax diagnostics" in context
    assert "TS1005" in context
