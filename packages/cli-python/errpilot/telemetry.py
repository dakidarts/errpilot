from __future__ import annotations

import os
import requests

from .config import get_config


def send_telemetry(event: str, payload: dict) -> bool:
    enabled = get_config("telemetry") is True or os.getenv("ERRPILOT_TELEMETRY") == "1"
    endpoint = os.getenv("ERRPILOT_TELEMETRY_URL") or get_config("telemetry_endpoint")
    if not enabled or not endpoint:
        return False
    try:
        res = requests.post(endpoint, json={"event": event, "payload": payload}, timeout=2)
        return res.ok
    except Exception:
        return False
