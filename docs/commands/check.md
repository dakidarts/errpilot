# `errpilot check` — CI Guardrails

Fail CI builds when critical errors remain in logs.

---

## Synopsis

```bash
errpilot check <logs...> [options]
```

---

## Description

The `check` command scans logs for error blocks and fails if any meet or exceed the chosen severity threshold.

It’s designed for CI guardrails where you want a fast, deterministic “stop the line” signal without full LLM analysis.

---

## Options

| Option | Description |
|--------|-------------|
| `--severity <level>` | Severity threshold (`critical`, `error`, `warning`) |
| `--max-errors <n>` | Max error blocks to scan (default: 50) |
| `--json` | Output JSON summary |
| `--ci` | Emit CI-native annotations |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |

---

## Examples

```bash
# Fail on critical errors only
errpilot check build.log --severity critical --ci

# Fail on any error
errpilot check build.log --severity error

# JSON output for pipeline parsing
errpilot check build.log --json
```

---

## Output

In CI mode, `errpilot check` emits CI-native annotations and exits non‑zero when failures are detected.
