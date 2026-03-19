from __future__ import annotations

import re
import subprocess
from pathlib import Path


def extract_diff_paths(diff_body: str) -> list[Path]:
    paths: list[Path] = []
    seen = set()
    for line in str(diff_body).splitlines():
        if not line.startswith("+++ "):
            continue
        raw = line[4:].strip()
        if not raw or raw == "/dev/null":
            continue
        normalized = re.sub(r"^b/", "", raw)
        if normalized in seen:
            continue
        seen.add(normalized)
        paths.append(Path(normalized))
    return paths


def capture_snapshot(paths: list[Path], base_dir: Path) -> dict[str, dict]:
    snapshot: dict[str, dict] = {}
    for rel in paths:
        abs_path = rel if rel.is_absolute() else (base_dir / rel)
        key = str(rel)
        if abs_path.exists():
            snapshot[key] = {"path": abs_path, "existed": True, "content": abs_path.read_bytes()}
        else:
            snapshot[key] = {"path": abs_path, "existed": False, "content": None}
    return snapshot


def restore_snapshot(snapshot: dict[str, dict], unstage: bool = False) -> None:
    restored: list[str] = []
    for entry in snapshot.values():
        path = Path(entry["path"])
        if entry.get("existed"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(entry["content"] or b"")
            restored.append(str(path))
            continue
        if path.exists():
            try:
                path.unlink()
            except Exception:
                pass
        restored.append(str(path))
    if unstage and restored:
        subprocess.run(["git", "reset", "--", *restored], check=False)
