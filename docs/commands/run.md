# `errpilot run` — Execute and Analyze

**Run a command and automatically analyze any errors.**

---

## Synopsis

```bash
errpilot run <command...> [options]
```

---

## Description

The `run` command executes a shell command and automatically analyzes any errors that occur. It combines execution and analysis in one step.

- Runs the command and captures output
- If successful, reports success
- If failed, provides AI-powered error analysis

---

## Usage

### Basic Run

```bash
errpilot run npm test
```

### Run with Analysis

```bash
errpilot run python app.py
errpilot run cargo build
errpilot run go test ./...
```

### CI Mode

```bash
errpilot run --ci npm test
```

---

## Options

### Provider Options

| Option | Description |
|--------|-------------|
| `-p, --provider <provider>` | LLM provider to use |
| `-m, --model <model>` | LLM model name |
| `--api-key <key>` | Override API key |
| `--base-url <url>` | Override API base URL |

### Output Options

| Option | Description |
|--------|-------------|
| `--json` | Output structured JSON |
| `--raw` | Output raw LLM response |
| `--compact` | Compact output (minimal lines) |
| `--no-highlight` | Disable syntax highlighting |
| `--timeout` | Provider request timeout in seconds |
| `--retries` | Provider retry count |
| `--retry-backoff` | Retry backoff base seconds |
| `--debug` | Print safe request metadata |
| `--prompt <name>` | Force a prompt template name |
| `--security` | Focus on defensive security hardening |
| `--no-color` | Disable color output |
| `--theme <name>` | Color theme |

### Context Options

| Option | Description |
|--------|-------------|
| `--context <path...>` | Extra file(s) or project root for context |
| `--context-lines <n>` | Max lines per snippet for context |
| `--context-max-files <n>` | Max files to include for context |
| `--context-max-bytes <bytes>` | Max file size (bytes) for full context |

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
| `errpilot redact-observability` | Inspect redaction history, hit rules, and changed-rate trends |

### CI Options

| Option | Description |
|--------|-------------|
| `--ci` | CI-native annotations + exit code |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |

---

## Examples

### Run Tests

```bash
# npm
errpilot run npm test

# yarn
errpilot run yarn test

# pytest
errpilot run pytest

# cargo
errpilot run cargo test
```

### Run Build

```bash
# TypeScript
errpilot run tsc

# Rust
errpilot run cargo build

# Go
errpilot run go build
```

### Run Application

```bash
# Python
errpilot run python app.py

# Node.js
errpilot run node app.js
```

### CI Mode with Annotations

```bash
errpilot run --ci npm test
errpilot run --ci cargo test
```

### With Provider Override

```bash
errpilot run --provider openai --model gpt-4.1-mini npm test
```

---

## Example Output

### Successful Command

```
  🚀 Running: echo "Hello"

Hello

  ✅ Command completed successfully — no errors detected!
```

### Failed Command

```
  🚀 Running: npm test

  ❌ Execution failed

  ── Raw Error Output ──
  FAIL src/test.js
  TypeError: Cannot read property 'name' of undefined

  🧠 AI Debug Analysis
  ────────────────────────────────────────────────────────

  ❌ Error Detected: TypeError

  🧠 What it means:
  You're trying to access the 'name' property on undefined.

  💡 Fix:
  Check that the object exists before accessing properties:
    if (obj && obj.name) { ... }

  ────────────────────────────────────────────────────────
    Powered by ErrPilot
  ────────────────────────────────────────────────────────
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Command succeeded |
| `1` | Command failed (or CI mode with errors) |

---

## How It Works

1. **Execute Command** — Runs the command via shell
2. **Capture Output** — Collects stdout and stderr
3. **Check Exit Code** — Determines if command failed
4. **Analyze Errors** — If failed, sends error to LLM
5. **Display Results** — Shows output and analysis

---

## Tips

### For Long-Running Commands

The command runs to completion before analysis:

```bash
errpilot run npm run build:production
```

### For Interactive Commands

Interactive commands may not work well. Use for non-interactive commands:

```bash
# Good
errpilot run npm test

# Not recommended (interactive)
errpilot run npm init
```

### CI Integration

Use `--ci` for GitHub Actions:

```bash
errpilot run --ci npm test
```

### Suppress Command Output

If you only want the analysis:

```bash
errpilot run npm test 2>&1 | errpilot
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot`](analyze.md) | Analyze an error message |
| [`errpilot fix`](fix.md) | Generate fixes from error logs |
| [`errpilot batch`](batch.md) | Analyze multiple logs |
| `errpilot context-observability` | Inspect context builder usage and sizing trends |

---

## Troubleshooting

### Command Not Found

Ensure the command is in your PATH:

```bash
which npm
which python
```

### No Error Analysis

If the command succeeds, no analysis is shown. Check the exit code:

```bash
npm test; echo "Exit code: $?"
```

### Timeout

Long-running commands work fine, but ensure they eventually complete.

---

## Next Steps

- [Analyze Command](analyze.md) — Analyze existing errors
- [Fix Command](fix.md) — Generate automatic fixes
- [CI Integration Guide](../guides/ci-integration.md) — GitHub Actions setup

---

<div align="center">

**Fixing errors faster?** Try [`errpilot fix`](fix.md) for patches 🚀

</div>
