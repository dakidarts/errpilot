from __future__ import annotations

import json
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import errpilot.cache as cache
import errpilot.config as config


FIX_RESPONSE = "\n".join([
    "🛠 Fix Summary:",
    "- add the two numbers",
    "",
    "✅ Why this fix is safe:",
    "- explicit conversion",
    "",
    "📁 Patched Files:",
    "FILE: app.py",
    "",
    "🧾 Diff:",
    "diff --git a/app.py b/app.py",
    "--- a/app.py",
    "+++ b/app.py",
    "@@ -1,3 +1,3 @@",
    " def add(a, b):",
    "-    return a - b",
    "+    return int(a) + int(b)",
    " ",
    "",
    "🧪 Tests:",
    "Run pytest.",
    "",
    "⚠️ Notes:",
    "None.",
])


class _Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        body = json.dumps({
            "choices": [{"message": {"content": FIX_RESPONSE}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        return


@pytest.fixture()
def server_url():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/v1"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def test_fix_apply_preserves_blank_context_line(tmp_path, monkeypatch, server_url):
    root = tmp_path / "repo"
    root.mkdir()
    (root / "app.py").write_text("def add(a, b):\n    return a - b\n\nresult = add(2, 3)\nprint(result)\n")
    (root / "error.log").write_text(
        'Traceback (most recent call last):\n  File "app.py", line 2, in add\n    return a - b\nTypeError: unsupported operand type(s)\n'
    )
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=root, check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=root, check=True)
    subprocess.run(["git", "add", "."], cwd=root, check=True)
    subprocess.run(["git", "commit", "-qm", "init"], cwd=root, check=True)

    config.CONFIG_DIR = tmp_path / "config"
    config.CONFIG_FILE = config.CONFIG_DIR / "config.toml"
    cache.CACHE_DIR = tmp_path / "cache"
    monkeypatch.chdir(root)

    result = subprocess.run(
        [
            sys.executable, "-c", "from errpilot.cli import cli_main; cli_main()",
            "fix", "error.log",
            "--apply",
            "--no-cache",
            "--no-provider-auto-fallback",
            "--provider", "openai",
            "--model", "gpt-test",
            "--api-key", "sk-test",
            "--base-url", server_url,
        ],
        cwd=root,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
    assert "return int(a) + int(b)" in (root / "app.py").read_text()
