from __future__ import annotations

from errpilot.detector import detect_language


def test_detect_python_traceback() -> None:
    error = """Traceback (most recent call last):
  File "app.py", line 42, in <module>
    result = count + " items"
TypeError: unsupported operand type(s) for +: 'int' and 'str'"""
    result = detect_language(error)
    assert result.get("language") == "python"


def test_detect_django_framework() -> None:
    error = """Traceback (most recent call last):
  File "manage.py", line 22, in <module>
    main()
  File "/site-packages/django/core/management/__init__.py", line 442
django.core.exceptions.ImproperlyConfigured: ..."""
    result = detect_language(error)
    assert result.get("language") == "python"
    assert result.get("framework") == "django"


def test_detect_javascript() -> None:
    error = """TypeError: Cannot read properties of undefined (reading 'map')
    at Object.<anonymous> (/app/index.js:15:20)
    at Module._compile (node:internal/modules/cjs/loader:1376:14)"""
    result = detect_language(error)
    assert result.get("language") == "javascript"


def test_detect_cpp() -> None:
    error = """main.cpp:10:5: error: expected ';' before 'return'
g++ -std=c++17 main.cpp"""
    result = detect_language(error)
    assert result.get("language") == "cpp"


def test_unknown_language() -> None:
    result = detect_language("Something went wrong somewhere")
    assert result.get("language") == "unknown"
    assert float(result.get("confidence") or 0.0) == 0.0
