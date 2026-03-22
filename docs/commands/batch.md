# `errpilot batch` — Batch Processing

**Analyze multiple error logs and summarize results.**

---

## Synopsis

```bash
errpilot batch <inputs...> [options]
```

---

## Description

The `batch` command processes multiple error log files at once and provides a summarized analysis. Useful for:

- Build logs with multiple errors
- CI/CD pipeline failures
- Test suite failures
- Large error reports

---

## Usage

### Basic Batch Analysis

```bash
errpilot batch build.log test.log
```

### Read from Stdin

```bash
cat errors.log | errpilot batch -
```

### Summary Only

```bash
errpilot batch build.log --summary-only
```

### JSON Output

```bash
errpilot batch build.log test.log --json
```

---

## Options

### Provider Options

| Option | Description |
|--------|-------------|
| `-p, --provider <provider>` | LLM provider |
| `-m, --model <model>` | LLM model name |
| `--api-key <key>` | Override API key |
| `--base-url <url>` | Override API base URL |

### Output Options

| Option | Description |
|--------|-------------|
| `--json` | Output structured JSON |
| `--raw` | Output raw LLM responses |
| `--summary-only` | Only output summary |
| `--no-color` | Disable color output |
| `--compact` | Compact output |
| `--no-highlight` | Disable syntax highlighting |
| `--timeout` | Provider request timeout in seconds |
| `--retries` | Provider retry count |
| `--retry-backoff` | Retry backoff base seconds |
| `--debug` | Print safe request metadata |
| `--prompt <name>` | Force a prompt template name |
| `--security` | Focus on defensive security hardening |
| `--theme <name>` | Color theme |

### Processing Options

| Option | Description |
|--------|-------------|
| `--max-errors <n>` | Max errors to analyze |
| `--max-lines-per-block <n>` | Max lines captured per detected error block |

### Cache Options

| Option | Description |
|--------|-------------|
| `--no-cache` | Disable response cache |
| `--cache-ttl <hours>` | Cache TTL in hours |

### Redaction Options

| Option | Description |
|--------|-------------|
| `--no-redact` | Disable secret redaction |
| `--redact-emails` | Redact email addresses |

### CI Options

| Option | Description |
|--------|-------------|
| `--ci` | CI-native annotations |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |

---

## Examples

### Analyze Multiple Logs

```bash
# Two log files
errpilot batch build.log test.log

# Multiple logs
errpilot batch build.log test.log lint.log
```

### Summary Only

```bash
errpilot batch build.log --summary-only
```

### JSON Output for Processing

```bash
errpilot batch build.log test.log --json | jq .
```

### CI Mode

```bash
errpilot batch build.log --ci
```

### Limit Errors Analyzed

```bash
errpilot batch build.log --max-errors 10
```

### Read from Stdin

```bash
cat errors.log | errpilot batch -
```

### With Provider Override

```bash
errpilot batch build.log --provider openai --model gpt-4.1-mini
```

---

## Example Output

```
──────────────────────────────────────────────────────────
  📊 Batch Analysis Summary
──────────────────────────────────────────────────────────

📁 Files Analyzed: 2
❌ Total Errors: 5

📋 Error Types:
  - TypeError (2)
  - ReferenceError (1)
  - SyntaxError (1)
  - BuildError (1)

🔍 Top Issues:
  1. Undefined variable access (3 occurrences)
  2. Type mismatch (2 occurrences)

💡 Recommendations:
  - Add null checks before property access
  - Review type annotations
  - Run linter before committing

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

---

## Input Formats

### File Paths

```bash
errpilot batch build.log test.log
```

### Stdin

Use `-` to read from stdin:

```bash
cat errors.log | errpilot batch -
```

### Mixed

```bash
errpilot batch build.log - test.log
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Batch analysis completed |
| `1` | Analysis failed or errors in CI mode |

---

## Tips

### Large Log Files

Limit the number of errors analyzed:

```bash
errpilot batch build.log --max-errors 20
```

### CI Integration

Use `--ci` for GitHub Actions:

```bash
errpilot batch build.log --ci
```

### Programmatic Processing

Use JSON output for scripting:

```bash
errpilot batch build.log --json | jq '.summary'
```

### Inspect Batch Parser History

Use the new observability command to inspect extraction quality and parser trends:

```bash
errpilot batch-observability --section summary
errpilot batch-observability --section recent --json
errpilot batch-observability --clear
```

### Faster Repeat Analysis

Cache is enabled by default:

```bash
# Uses cache for repeat analysis
errpilot batch build.log

# Disable cache for fresh analysis
errpilot batch build.log --no-cache
```

---

## Use Cases

### Build Failures

```bash
errpilot batch build.log --summary-only
```

### Test Suite Failures

```bash
errpilot batch test-results.log --max-errors 10
```

### CI Pipeline Logs

```bash
errpilot batch pipeline.log --ci --json
```

### Multiple Language Errors

```bash
errpilot batch frontend.log backend.log
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot`](analyze.md) | Analyze single error |
| [`errpilot fix`](fix.md) | Generate fixes |
| [`errpilot run`](run.md) | Run and analyze |

---

## Troubleshooting

### No Errors Found

Ensure logs contain actual error messages.

### Too Many Errors

Limit analysis:

```bash
errpilot batch build.log --max-errors 5
```

### Slow Processing

- Use cache (default)
- Limit errors: `--max-errors`
- Use summary only: `--summary-only`

---

## Next Steps

- [Analyze Command](analyze.md) — Single error analysis
- [CI Integration Guide](../guides/ci-integration.md) — GitHub Actions setup
- [Fix Command](fix.md) — Generate fixes from errors

---

<div align="center">

**Got build failures?** Try [`errpilot fix`](fix.md) for automatic patches 🚀

</div>
