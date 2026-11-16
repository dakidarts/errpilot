from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

import errpilot.cache as cache
import errpilot.config as config
import errpilot.engine as engine
from errpilot.cli import app
from typer.testing import CliRunner


class _Handler(BaseHTTPRequestHandler):
    response_text = "TypeError Detected\n\nWhat it means:\nA value has the wrong type."

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        body = json.dumps({
            "choices": [{"message": {"content": self.response_text}}],
            "usage": {"prompt_tokens": 3, "completion_tokens": 4, "total_tokens": 7},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        return


@pytest.fixture()
def provider_server():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/v1"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def test_analyze_end_to_end_over_http(tmp_path, monkeypatch, provider_server):
    config.CONFIG_DIR = tmp_path / "config"
    config.CONFIG_FILE = config.CONFIG_DIR / "config.toml"
    cache.CACHE_DIR = tmp_path / "cache"
    monkeypatch.chdir(tmp_path)
    config._save(config.DEFAULTS.copy())

    result = engine.analyze_error_detailed(
        "TypeError: boom",
        {
            "provider": "openai",
            "model": "gpt-4.1-mini",
            "api_key": "sk-test",
            "base_url": provider_server,
            "cache": False,
            "provider_auto_fallback": False,
            "provider_fallbacks": [],
        },
    )
    assert result["raw"].startswith("TypeError Detected")
    assert result["meta"]["provider"] == "openai"

    cli_result = CliRunner().invoke(
        app,
        [
            "analyze",
            "--json",
            "--provider", "openai",
            "--model", "gpt-4.1-mini",
            "--api-key", "sk-test",
            "--base-url", provider_server,
            "--no-cache",
            "TypeError: boom",
        ],
    )
    assert cli_result.exit_code == 0, cli_result.stdout
    payload = json.loads(cli_result.stdout)
    assert payload["meta"]["provider"] == "openai"
    assert "TypeError Detected" in payload["raw"]
