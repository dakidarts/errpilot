# `errpilot` — Analyze Errors

**The main ErrPilot command for analyzing error messages.**

---

## Synopsis

```bash
errpilot [options] [error...]
```

---

## Description

The main `errpilot` command analyzes error messages and provides:

- Plain-English explanations of what went wrong
- Root cause analysis
- Concrete fix suggestions with code examples
- Related tips and best practices

You can pass the error as an argument or pipe it from stdin.

---

## Usage

### Pass Error as Argument

```bash
errpilot "TypeError: unsupported operand type(s) for +: 'int' and 'str'"
```

### Pipe from Stdin

```bash
python app.py 2>&1 | errpilot
npm run build 2>&1 | errpilot
cargo build 2>&1 | errpilot
```

### With Provider Override

```bash
errpilot --provider openai --model gpt-4.1-mini "error message"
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
| `--dry-run` | No-op (for CI smoke checks) |

---

## Examples

### Basic Usage

```bash
# Analyze a Python error
errpilot "TypeError: 'NoneType' object is not subscriptable"

# Analyze a JavaScript error
errpilot "ReferenceError: Cannot access 'x' before initialization"

# Analyze a Rust error
errpilot "error[E0382]: borrow of moved value"
```

### Piped Input

```bash
# Python
python app.py 2>&1 | errpilot

# Node.js
npm test 2>&1 | errpilot

# Rust
cargo build 2>&1 | errpilot

# Go
go build 2>&1 | errpilot
```

### CI Mode

```bash
# CI-native annotations
errpilot --ci "TypeError: x is not a function"

# With exit code for CI
python test.py 2>&1 | errpilot --ci
```

### JSON Output

```bash
# Structured JSON for programmatic use
errpilot --json "error message"
```

### Provider Override

```bash
# Use OpenAI for this analysis
errpilot --provider openai --model gpt-4.1-mini "error"

# Use local Ollama
errpilot --provider ollama --model qwen3.5:4b "error"

# Context-aware analysis
errpilot "TypeError: x is not a function" --context ./src/utils.js

# Quickstart (self-diagnostic + sample analysis)
errpilot --quickstart
```

---

## Example Output

```
──────────────────────────────────────────────────────────
  🚀 ErrPilot Analysis
──────────────────────────────────────────────────────────

❌ Error Detected: TypeError

🧠 What it means:
You're trying to add a string and an integer together,
which Python doesn't allow.

📍 Where:
line 42 in app.py

🔍 Root Cause:
Python requires explicit type conversion when combining
different types with the + operator.

💡 Fix:
Convert the integer to a string first:
  result = str(age) + " years old"

🔗 Related:
Use f-strings for cleaner formatting:
  result = f"{age} years old"

  🧩 Provider: openai · gpt-4.1-mini
  🧾 Tokens: req 512 • res 214 • total 726

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Analysis completed successfully |
| `1` | Analysis failed or error in CI mode |

---

## How It Works

1. **Error Detection** — Identifies the error type and location
2. **Plugin Analysis** — Language-specific plugins enhance context
3. **LLM Analysis** — AI provides explanation and fix suggestions
4. **Formatted Output** — Results displayed with syntax highlighting (Node: token-based; Python: heuristic line tinting)

---

## Tips

### For Long Errors

Pipe from a file or command:
```bash
python app.py 2>&1 | errpilot
```

### For CI/CD

Use `--ci` mode for CI-native annotations:
```bash
errpilot --ci "error"
```

### For Programmatic Use

Use `--json` for structured output:
```bash
errpilot --json "error" | jq .
```

### When Confidence Is Low

ErrPilot will suggest a Stack Overflow search query to help you dig deeper.

### Faster Repeat Analysis

Cache is enabled by default. Disable with `--no-cache`:
```bash
errpilot --no-cache "error"
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot run`](run.md) | Execute a command and analyze errors |
| [`errpilot fix`](fix.md) | Generate patches from error logs |
| [`errpilot batch`](batch.md) | Analyze multiple error logs |
| `errpilot context-observability` | Inspect context builder usage and sizing trends |

---

## Troubleshooting

### No Output

Ensure you're passing an error:
```bash
errpilot "error message"
```

### Provider Error

Check your provider configuration:
```bash
errpilot config get provider
errpilot providers doctor
```

### Slow Response

- Use local Ollama for faster responses
- Enable caching (default): remove `--no-cache`
- Use a smaller/faster model

---

## Next Steps

- [Run Command](run.md) — Execute and analyze in one step
- [Fix Command](fix.md) — Generate automatic fixes
- [Configuration](../configuration.md) — Set up your provider

---

<div align="center">

**Ready to fix?** Try [`errpilot fix`](fix.md) for automatic patches 🚀

</div>
