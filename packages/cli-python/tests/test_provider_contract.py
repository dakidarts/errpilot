from errpilot.provider_contract import validate_and_normalize_provider_response


def test_provider_contract_accepts_string():
    out = validate_and_normalize_provider_response("ok")
    assert out["text"] == "ok"
    assert out["stats"] == {}


def test_provider_contract_normalizes_stats():
    out = validate_and_normalize_provider_response({
        "text": "hello",
        "stats": {
            "usage": {"promptTokens": 10, "completionTokens": 4, "totalTokens": 14, "noise": "x"},
            "performance": {"tokensPerSecond": 2.5, "ignored": True},
        },
    })
    assert out["text"] == "hello"
    assert out["stats"]["usage"]["promptTokens"] == 10
    assert out["stats"]["performance"]["tokensPerSecond"] == 2.5


def test_provider_contract_rejects_empty_text():
    try:
        validate_and_normalize_provider_response({"text": "   "})
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "Provider contract violation" in str(exc)
