# ErrPilot Docs

**Stop Googling errors. Understand them instantly.**

ErrPilot is a fast CLI that turns raw errors into clear explanations and fix suggestions. It works locally (Ollama) or across top cloud providers and is built for CI, batch logs, and real-world debugging.

## Demo (GIFs Coming)

- Error → Explanation → Fix
- Log file → Patch + Diff
- CI output → Annotations

## Quick Start

```bash
npm install -g errpilot

# Pipe an error
python app.py 2>&1 | errpilot

# Run a command
errpilot run npm test

# Fix mode from a log
errpilot fix error.log
```

## Fix Mode (Patch + Diff)

```bash
errpilot fix error.log
errpilot fix error.log --apply
errpilot fix error.log --apply --test npm test --apply-rollback
```

## Batch Mode (Logs at Scale)

```bash
errpilot batch build.log test.log
errpilot batch build.log --summary-only
```

## CI Mode (GitHub Actions)

```bash
errpilot --ci "TypeError: x is not a function"
errpilot run --ci npm test
```

## Providers

```bash
# See all providers
errpilot providers --details

# Diagnose + check models
errpilot providers doctor --all-models 100

# OpenAI-compatible custom endpoint
errpilot --provider compat --base-url https://api.example.com/v1 --api-key sk-... --model <model>
```

## Built-In Plugins

- Python
- JavaScript/Node.js
- Rust
- Go
- PHP
- C#
- C
- C++
- Ruby
- Java
- Dart/Flutter
- Kotlin
- Swift

## CLI Reference

Full CLI documentation is in `docs/cli.md`.
