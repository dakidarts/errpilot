from __future__ import annotations

import re
from typing import Any, Dict, List


def _rx(pattern: str, flags: int = 0) -> re.Pattern:
    return re.compile(pattern, flags)


LANGUAGE_PATTERNS: List[Dict[str, Any]] = [
    {
        "language": "python",
        "patterns": [
            _rx(r"Traceback \(most recent call last\)", re.I),
            _rx(r'File ".*\.py", line \d+', re.I),
            _rx(r"^\w*Error:", re.M),
            _rx(r"^\w*Warning:", re.M),
            _rx(r"ModuleNotFoundError"),
            _rx(r"IndentationError"),
            _rx(r"SyntaxError"),
            _rx(r"NameError"),
            _rx(r"AttributeError"),
            _rx(r"ImportError"),
        ],
        "frameworks": [
            {"name": "django", "patterns": [_rx(r"django\.", re.I), _rx(r"manage\.py", re.I), _rx(r"views\.py", re.I), _rx(r"models\.py", re.I)]},
            {"name": "flask", "patterns": [_rx(r"flask\.", re.I), _rx(r"werkzeug", re.I)]},
            {"name": "fastapi", "patterns": [_rx(r"fastapi", re.I), _rx(r"uvicorn", re.I), _rx(r"starlette", re.I)]},
            {"name": "pytest", "patterns": [_rx(r"pytest", re.I), _rx(r"FAILED.*\.py::", re.I)]},
        ],
    },
    {
        "language": "javascript",
        "patterns": [
            _rx(r"ReferenceError:"),
            _rx(r"TypeError:.*is not a function"),
            _rx(r"TypeError:.*is not defined"),
            _rx(r"SyntaxError:.*Unexpected token"),
            _rx(r"at Object\.<anonymous>"),
            _rx(r"at Module\._compile"),
            _rx(r"\.js:\d+:\d+"),
            _rx(r"ERR_MODULE_NOT_FOUND"),
            _rx(r"Cannot find module"),
        ],
        "frameworks": [
            {"name": "react", "patterns": [_rx(r"react", re.I), _rx(r"jsx", re.I), _rx(r"component", re.I), _rx(r"useState", re.I)]},
            {"name": "nextjs", "patterns": [_rx(r"next", re.I), _rx(r"getServerSideProps", re.I), _rx(r"getStaticProps", re.I)]},
            {"name": "express", "patterns": [_rx(r"express", re.I), _rx(r"middleware", re.I), _rx(r"router", re.I)]},
            {"name": "node", "patterns": [_rx(r"node:", re.I), _rx(r"at Module", re.I), _rx(r"node_modules")]},
        ],
    },
    {
        "language": "typescript",
        "patterns": [
            _rx(r"\.ts:\d+:\d+"),
            _rx(r"TS\d{4}:"),
            _rx(r"error TS\d+"),
            _rx(r"Type .* is not assignable to type"),
            _rx(r"Property .* does not exist on type"),
        ],
        "frameworks": [
            {"name": "angular", "patterns": [_rx(r"angular", re.I), _rx(r"@Component", re.I)]},
            {"name": "nestjs", "patterns": [_rx(r"nestjs", re.I), _rx(r"@Injectable", re.I)]},
        ],
    },
    {
        "language": "php",
        "patterns": [
            _rx(r"PHP Fatal error:", re.I),
            _rx(r"PHP Parse error:", re.I),
            _rx(r"PHP Warning:", re.I),
            _rx(r"PHP Notice:", re.I),
            _rx(r"in .*\.php on line \d+", re.I),
            _rx(r"Stack trace:", re.I),
        ],
        "frameworks": [
            {"name": "laravel", "patterns": [_rx(r"laravel", re.I), _rx(r"Illuminate\\", re.I)]},
            {"name": "symfony", "patterns": [_rx(r"symfony", re.I)]},
            {"name": "wordpress", "patterns": [_rx(r"wp-content", re.I), _rx(r"wp-includes", re.I)]},
        ],
    },
    {
        "language": "csharp",
        "patterns": [
            _rx(r"System\.[A-Za-z]+Exception"),
            _rx(r"Unhandled Exception", re.I),
            _rx(r"at .+ in .+\.cs:line \d+"),
            _rx(r"\bCS\d{4}\b"),
        ],
        "frameworks": [
            {"name": "dotnet", "patterns": [_rx(r"\.NET", re.I), _rx(r"dotnet", re.I)]},
            {"name": "aspnet", "patterns": [_rx(r"ASP\.NET", re.I), _rx(r"Microsoft\.AspNetCore", re.I)]},
        ],
    },
    {
        "language": "ruby",
        "patterns": [
            _rx(r"NoMethodError"),
            _rx(r"NameError"),
            _rx(r"ArgumentError"),
            _rx(r"SyntaxError"),
            _rx(r"from .*\.rb:\d+"),
            _rx(r"ruby \d+\.\d+", re.I),
        ],
        "frameworks": [{"name": "rails", "patterns": [_rx(r"rails", re.I), _rx(r"activerecord", re.I)]}],
    },
    {
        "language": "rust",
        "patterns": [
            _rx(r"error\[E\d{4}\]"),
            _rx(r"error: aborting due to"),
            _rx(r"cannot borrow .* as mutable"),
            _rx(r"lifetime .* required"),
            _rx(r"lifetime may not live long enough"),
            _rx(r"does not live long enough"),
            _rx(r"move occurs because"),
            _rx(r"borrowed value does not live long enough"),
            _rx(r"missing lifetime specifier"),
            _rx(r"cargo", re.I),
            _rx(r"rustc", re.I),
        ],
        "frameworks": [
            {"name": "actix", "patterns": [_rx(r"actix", re.I)]},
            {"name": "tokio", "patterns": [_rx(r"tokio", re.I)]},
        ],
    },
    {
        "language": "go",
        "patterns": [
            _rx(r"panic:"),
            _rx(r"goroutine \d+"),
            _rx(r"runtime error:"),
            _rx(r"\.go:\d+"),
            _rx(r"undefined:.*\w+"),
            _rx(r"cannot use .* as .* in"),
            _rx(r"imported and not used"),
            _rx(r"declared but not used"),
            _rx(r"go build", re.I),
            _rx(r"go run", re.I),
        ],
        "frameworks": [
            {"name": "gin", "patterns": [_rx(r"gin\.", re.I), _rx(r"gin-gonic", re.I)]},
            {"name": "echo", "patterns": [_rx(r"echo\.", re.I), _rx(r"labstack", re.I)]},
        ],
    },
    {
        "language": "java",
        "patterns": [
            _rx(r"Exception in thread"),
            _rx(r"at .*\(.*\.java:\d+\)"),
            _rx(r"NullPointerException"),
            _rx(r"ClassNotFoundException"),
            _rx(r"\.java:\d+"),
        ],
        "frameworks": [{"name": "spring", "patterns": [_rx(r"springframework", re.I), _rx(r"spring boot", re.I)]}],
    },
    {
        "language": "kotlin",
        "patterns": [
            _rx(r"at .*\(.*\.kt:\d+\)"),
            _rx(r"kotlin\.", re.I),
            _rx(r"KotlinNullPointerException"),
            _rx(r"UninitializedPropertyAccessException"),
            _rx(r"\.kt:\d+"),
        ],
        "frameworks": [{"name": "ktor", "patterns": [_rx(r"ktor", re.I)]}],
    },
    {
        "language": "dart",
        "patterns": [
            _rx(r"NoSuchMethodError"),
            _rx(r"RangeError"),
            _rx(r"#\d+\s+.+\(.+\.dart:\d+:\d+\)"),
            _rx(r"\.dart:\d+:\d+"),
            _rx(r"flutter", re.I),
        ],
        "frameworks": [{"name": "flutter", "patterns": [_rx(r"flutter", re.I), _rx(r"widgets", re.I), _rx(r"rendering", re.I)]}],
    },
    {
        "language": "swift",
        "patterns": [
            _rx(r"fatal error:", re.I),
            _rx(r"unexpectedly found nil", re.I),
            _rx(r"\.swift:\d+:\d+"),
        ],
        "frameworks": [{"name": "swiftui", "patterns": [_rx(r"SwiftUI", re.I)]}],
    },
    {
        "language": "c",
        "patterns": [
            _rx(r"error:.*\.c:\d+"),
            _rx(r"warning:.*\.c:\d+"),
            _rx(r"implicit declaration of function"),
            _rx(r"undefined reference to"),
            _rx(r"segmentation fault", re.I),
            _rx(r"SIGSEGV", re.I),
            _rx(r"gcc .*\.c(?!pp|xx)", re.I),
            _rx(r"clang .*\.c(?!pp|xx)", re.I),
        ],
        "frameworks": [],
    },
    {
        "language": "cpp",
        "patterns": [
            _rx(r"error:.*\.cpp:\d+"),
            _rx(r"error:.*\.cc:\d+"),
            _rx(r"error:.*\.cxx:\d+"),
            _rx(r"undefined reference to"),
            _rx(r"segmentation fault", re.I),
            _rx(r"core dumped", re.I),
            _rx(r"g\+\+", re.I),
            _rx(r"clang\+\+", re.I),
            _rx(r"-std=c\+\+", re.I),
        ],
        "frameworks": [],
    },
]


def detect_language(text: str) -> dict:
    payload = str(text or "")
    best_match: Dict[str, Any] = {"language": "unknown", "framework": None, "confidence": 0.0}

    for lang_def in LANGUAGE_PATTERNS:
        patterns = lang_def.get("patterns") or []
        if not patterns:
            continue
        match_count = 0
        for pattern in patterns:
            try:
                if pattern.search(payload):
                    match_count += 1
            except Exception:
                continue
        if match_count <= 0:
            continue

        confidence = float(match_count) / float(len(patterns))
        if confidence > float(best_match.get("confidence") or 0.0):
            next_match = {"language": lang_def.get("language") or "unknown", "framework": None, "confidence": confidence}
            for framework in lang_def.get("frameworks") or []:
                for fw_pattern in framework.get("patterns") or []:
                    try:
                        if fw_pattern.search(payload):
                            next_match["framework"] = framework.get("name")
                            break
                    except Exception:
                        continue
                if next_match.get("framework"):
                    break
            best_match = next_match

    return best_match
