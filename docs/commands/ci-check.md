# `errpilot ci-check`

Runtime-aware CI guardrail that fails on severe errors and optionally on recurring known patterns.

## Usage

```bash
errpilot ci-check <inputs...> [options]
```

## Examples

```bash
errpilot ci-check logs/app.log logs/worker.log --severity error
errpilot ci-check build.log --no-fail-known
errpilot ci-check build.log --ai-group
errpilot ci-check build.log --ci
errpilot ci-check build.log --json
```

Key options:
- `--severity <level>`: `critical`, `error`, or `warning` threshold.
- `--fail-known` / `--no-fail-known`: fail when previously seen fingerprints reappear.
- `--ai-group`: use provider-assisted semantic grouping for recurring pattern checks.
- `--ci`: emit GitHub Actions annotations.
- `--workspace <path>`: workspace scope used for known fingerprint memory.
