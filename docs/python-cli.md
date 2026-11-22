# Python CLI

ErrPilot ships a full-featured Python CLI covering the same core analysis, fix,
batch, provider, prompt, pilot, and observability workflows as the Node.js
version. Interactive `heal` loops remain Node-only; Python users can run
`errpilot fix --apply --test` for the same apply/validate/rollback behavior.

## Install

### From PyPI (released version)

```bash
pip install errpilot
```

### From source (development)

```bash
cd packages/cli-python
pip install -e .
```

### Requirements

- Python 3.10+
- Dependencies are installed automatically: `rich`, `requests`, `platformdirs`, `typer`, `pydantic`, `tomli-w`

---

## Quick Start

```bash
# Analyze an error message
errpilot "TypeError: x is not a function"

# Pipe stderr from a failing command
python app.py 2>&1 | errpilot

# Run a command and analyze failures automatically
errpilot run pytest tests/

# Fix from a log file
errpilot fix error.log

# Project-wide fix suggestions
errpilot fix project
```

---

## Commands

### Runtime Pilot (Prod Mode)

```bash
# Ingest runtime log into workspace pilot store
errpilot pilot start app.log

# Show pilot state and top recurring clusters
errpilot pilot status

# Tail recent runtime events
errpilot tail --limit 20

# Explain latest runtime error in simple mode
errpilot explain last-error --simple

# Runtime-aware CI check (severity + recurring patterns)
errpilot ci-check app.log --severity critical
```

### `analyze` (default)

Analyze an error message and get AI-powered explanations.

```bash
# Basic usage
errpilot "TypeError: can only concatenate str (not 'int') to str"

# With pipe
npm run build 2>&1 | errpilot

# Specify provider and model
errpilot --provider openai --model gpt-4.1-mini "error message"

# Add file context
errpilot --context src/app.py --context lib/utils.py "error"

# JSON output for CI/automation
errpilot --json "error" > analysis.json

# Compact output (no banner, minimal formatting)
errpilot --compact "error"

# Raw response (unformatted AI output)
errpilot --raw "error"

# Debug mode (shows request metadata)
errpilot --debug "error"

# CI annotation mode (GitHub Actions compatible)
errpilot --ci "error"
```

**Options:**

| Option | Description |
|--------|-------------|
| `-p, --provider <name>` | Provider to use (ollama, lmstudio, openai, anthropic, google, mistral, deepseek, xai, alibaba, kimi, minimax, zai, nvidia, meta-llama, meta, nemotron, openai-compatible, groq, together, fireworks, deepinfra, openrouter, cerebras, sambanova, azure, perplexity, ai21, cohere, huggingface, bedrock, chutes) |
| `-m, --model <name>` | Model name (overrides config default) |
| `--api-key <key>` | API key (or use environment variable) |
| `--base-url <url>` | Custom base URL for API-compatible providers |
| `--provider-fallbacks <providers>` | Ordered fallback providers (CSV/JSON list, e.g. `openai,anthropic`) |
| `--provider-auto-fallback` / `--no-provider-auto-fallback` | Enable or disable automatic fallback expansion |
| `--context <path>` | Add file/directory context (can be repeated) |
| `--context-lines <n>` | Lines of context around error locations (default: 80) |
| `--context-max-files <n>` | Max files to include in context (default: 4) |
| `--context-max-bytes <n>` | Max bytes for context (default: 200000) |
| `--json` | Output as JSON |
| `--raw` | Raw AI response without formatting |
| `--compact` | Compact output, no banner |
| `--dry-run` | Skip execution (for testing) |
| `--no-cache` | Disable response caching |
| `--cache-ttl <hours>` | Cache TTL in hours (default: 48) |
| `--timeout <seconds>` | Request timeout per provider attempt |
| `--retries <n>` | Number of retries on failure |
| `--retry-backoff <seconds>` | Base backoff for exponential retry |
| `--no-redact` | Disable automatic redaction of sensitive data |
| `--redact-emails` | Also redact email addresses |
| `--no-color` | Disable colored output |
| `--no-highlight` | Disable syntax highlighting |
| `--debug` | Show request/response metadata |
| `--ci` | Output CI-native annotations |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |
| `--theme <name>` | Color theme to use |

The Python CLI uses snake_case provider config keys, such as `cohere_key` and `huggingface_model`. MiniMax is currently available in the Python CLI only.

---

### `fix`

Generate fix suggestions from error logs with optional diff output.

```bash
# Fix from error log file
errpilot fix build-error.log

# Fix from stdin
pytest 2>&1 | errpilot fix --stdin

# Fix with file context
errpilot fix error.log --context src/

# Output diff only
errpilot fix error.log --diff-only

# Apply fix directly (uses git apply)
errpilot fix error.log --apply

# Check if fix applies cleanly
errpilot fix error.log --apply-check

# Interactive Fix Review (TUI)
errpilot fix error.log --tui

# Apply and stage changes
errpilot fix error.log --apply --apply-stage

# Apply with backup and rollback on test failure
errpilot fix error.log --apply --apply-backup=fix.patch --test "pytest" --apply-rollback

# Include specific files
errpilot fix error.log --include src/main.py --include src/utils.py

# Write output to file
errpilot fix error.log --out fix-suggestion.md

# Select specific error block (for logs with multiple errors)
errpilot fix error.log --block 1 --max-blocks 20

# Live Fix (watch + auto refresh)
errpilot fix error.log --watch

# Live Fix with safe auto-apply for tiny diffs
errpilot fix error.log --watch --auto-apply-safe --auto-apply-max-lines 8
```

**Options:**

| Option | Description |
|--------|-------------|
| `--log <path>` | Log file to analyze |
| `--stdin` | Read error from stdin |
| `--block <n>` | Select specific error block index |
| `--max-blocks <n>` | Max error blocks to extract (default: 20) |
| `--max-lines-per-block <n>` | Max lines per error block (default: 120) |
| `--max-files <n>` | Max context files (default: 4) |
| `--context-lines <n>` | Context lines around errors (default: 80) |
| `--max-file-bytes <n>` | Max bytes per file (default: 200000) |
| `--full-file` | Include full files in context |
| `--snippet` | Snippet-only context |
| `--include <path>` | Include specific files (can be repeated) |
| `--out <path>` | Write output to file |
| `--diff-only` | Show only the diff section |
| `--code-only` | Show only patched files list |
| `--apply` | Apply the diff to working tree |
| `--apply-check` | Check if diff applies cleanly |
| `--apply-stage` | Stage applied changes with git |
| `--apply-backup <path>` | Backup diff to path |
| `--apply-rollback` | Rollback on test failure |
| `--test <command>` | Run test command after apply |
| `--watch` | Live Fix: re-run when log changes |
| `--watch-interval <seconds>` | Poll interval for watch mode |
| `--auto-apply-safe` | Auto-apply tiny diffs in watch mode |
| `--auto-apply-max-lines <n>` | Max changed lines for safe auto-apply |
| `--provider, -p` | Provider to use |
| `--model, -m` | Model to use |
| `--api-key` | API key |
| `--base-url` | Custom base URL |
| `--json` | JSON output |
| `--raw` | Raw output |
| `--compact` | Compact output |
| `--no-cache` | Disable caching |
| `--cache-ttl <hours>` | Cache TTL |
| `--no-redact` | Disable redaction |
| `--redact-emails` | Redact emails |
| `--no-color` | No colors |
| `--no-highlight` | No syntax highlighting |
| `--debug` | Debug output |
| `--theme` | Theme name |

---

### `fix pwd`

Fix current working directory based on a goal.

```bash
# Fix with a goal
errpilot fix pwd "Improve error handling in the application"

# Fix specific files
errpilot fix pwd --file src/main.py --file src/utils.py "Add logging"

# Fix all files in a directory
errpilot fix pwd --dir src/ "Refactor to use async/await"

# Auto-discover project files
errpilot fix pwd --discover "Add type hints"
```

**Options:**

| Option | Description |
|--------|-------------|
| `--file <path>` | Specific files to include (can be repeated) |
| `--dir <path>` | Directories to scan (can be repeated) |
| `--discover, -d` | Auto-discover project files from CWD |
| `--max-files <n>` | Max files to include (default: 6) |
| `--context-lines <n>` | Context lines (default: 80) |
| `--max-file-bytes <n>` | Max bytes per file (default: 200000) |
| `--apply` | Apply suggested changes |
| `--provider, -p` | Provider |
| `--model, -m` | Model |
| `--api-key` | API key |
| `--base-url` | Base URL |
| `--json` | JSON output |
| `--raw` | Raw output |
| `--compact` | Compact output |
| `--no-cache` | Disable caching |
| `--cache-ttl <hours>` | Cache TTL |
| `--no-redact` | Disable redaction |
| `--redact-emails` | Redact emails |
| `--no-color` | No colors |
| `--no-highlight` | No highlighting |
| `--debug` | Debug output |
| `--theme` | Theme |

---

### `fix project`

Scan project files and suggest improvements.

```bash
# Analyze entire project
errpilot fix project

# With specific goal
errpilot fix project "Improve code quality and add error handling"

# Apply changes directly
errpilot fix project --apply

# Check before applying
errpilot fix project --apply-check

# Run tests after apply, rollback on failure
errpilot fix project --apply --test "pytest" --apply-rollback
```

**Options:**

| Option | Description |
|--------|-------------|
| `--max-files <n>` | Max files to scan (default: 12) |
| `--context-lines <n>` | Context lines (default: 80) |
| `--max-file-bytes <n>` | Max bytes per file (default: 200000) |
| `--apply` | Apply changes |
| `--apply-check` | Check if changes apply |
| `--apply-stage` | Stage applied changes |
| `--apply-backup <path>` | Backup diff |
| `--apply-rollback` | Rollback on test failure |
| `--test <command>` | Test command |
| `--provider, -p` | Provider |
| `--model, -m` | Model |
| `--api-key` | API key |
| `--base-url` | Base URL |
| `--json` | JSON output |
| `--raw` | Raw output |
| `--compact` | Compact output |
| `--no-cache` | Disable caching |
| `--cache-ttl <hours>` | Cache TTL |
| `--no-redact` | Disable redaction |
| `--redact-emails` | Redact emails |
| `--no-color` | No colors |
| `--no-highlight` | No highlighting |
| `--debug` | Debug output |
| `--theme` | Theme |

---

### `run`

Run a command and automatically analyze any errors.

```bash
# Run and analyze
errpilot run pytest tests/

# Run build command
errpilot run npm run build

# With context files
errpilot run make --context src/ --context Makefile

# JSON output
errpilot run cargo test --json
```

**Options:**

Same as `analyze` command plus the command to run as arguments.

---

### `batch`

Analyze multiple error logs/blocks at once.

```bash
# Analyze multiple log files
errpilot batch error1.log error2.log error3.log

# Limit max errors
errpilot batch *.log --max-errors 10

# Summary only
errpilot batch *.log --summary-only

# CI annotations for all errors
errpilot batch *.log --ci
```

**Options:**

| Option | Description |
|--------|-------------|
| `--max-errors <n>` | Max errors to analyze (default: 20) |
| `--compact` | Compact output |
| `--raw` | Raw output |
| `--summary-only` | Only show summary |
| `--dry-run` | Skip execution |
| `--no-cache` | Disable caching |
| `--cache-ttl <hours>` | Cache TTL |
| `--no-redact` | Disable redaction |
| `--redact-emails` | Redact emails |
| `--no-color` | No colors |
| `--no-highlight` | No highlighting |
| `--theme` | Theme |
| `--ci` | CI annotations |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |
| `--debug` | Debug output |
| `--json` | JSON output |
| `--provider, -p` | Provider |
| `--model, -m` | Model |
| `--api-key` | API key |
| `--base-url` | Base URL |

---

### `diagnose`

Check ErrPilot configuration and environment.

```bash
errpilot diagnose
```

Output shows:
- Python version
- Configured provider
- Configured model
- Cache status

---

### `quickstart`

Run a quickstart wizard that checks environment and runs a sample analysis.

```bash
errpilot --quickstart
# or
errpilot quickstart
```

---

## Subcommands

### `config`

Manage ErrPilot configuration.

```bash
# List all config
errpilot config list

# Get a specific value
errpilot config get provider

# Set a value
errpilot config set provider openai
errpilot config set openai_key sk-xxx

# Reset to defaults
errpilot config reset
```

---

### `providers`

Manage and probe AI providers.

```bash
# List all providers
errpilot providers list

# Show only active provider
errpilot providers list --active

# Show providers missing API keys
errpilot providers list --missing

# Missing-key hints only (CI-friendly, includes baseUrl/host in JSON/JSONL)
errpilot providers list --hint-only --missing

# JSONL output (streaming)
errpilot providers list --jsonl

# JSONL missing-key hints
errpilot providers list --hint-only --jsonl --missing

# Show environment variables needed
errpilot providers list --env

# Detailed provider info
errpilot providers list --details
errpilot providers list --perf

# Doctor: probe provider connectivity
errpilot providers doctor --probe

# Show latency timing in doctor output
errpilot providers doctor --latency

# Only show actionable hints (CI-friendly, includes baseUrl/host in JSON/JSONL)
errpilot providers doctor --hint-only

# Check all providers
errpilot providers doctor --doctor-all

# List available models for provider
errpilot providers doctor --all-models 50

# JSON hints for CI pipelines
errpilot providers doctor --hint-only --json

# JSONL hints for CI pipelines
errpilot providers doctor --hint-only --jsonl

# JSONL hints with auto-detect stream
errpilot providers doctor --hint-only --jsonl --auto

# JSON with timing (only when requested)
errpilot providers doctor --latency --json

# Combined JSON hints + timing
errpilot providers doctor --latency --json --hint-only

# JSON output
errpilot providers list --json
```

**Example Output:**

```
  🔌 Providers
  ────────────────────
  ollama (Ollama) — active, key set
  openai (OpenAI) — idle, key set
  xai (xAI (Grok)) — idle, key set
  anthropic (Anthropic) — idle, key missing
```

**JSON Example (providers list):**

```json
{
  "providers": [
    {
      "id": "ollama",
      "label": "Ollama",
      "active": true,
      "type": "ollama",
      "baseUrl": "http://localhost:11434"
    },
    {
      "id": "openai",
      "label": "OpenAI",
      "active": false,
      "type": "openai_compat",
      "baseUrl": "https://api.openai.com/v1"
    }
  ]
}
```

**JSONL Example (providers list):**

```jsonl
{"type":"provider","id":"ollama","label":"Ollama","active":true,"typeId":"ollama","baseUrl":"http://localhost:11434"}
{"type":"provider","id":"openai","label":"OpenAI","active":false,"typeId":"openai_compat","baseUrl":"https://api.openai.com/v1"}
{"type":"provider","id":"xai","label":"xAI (Grok)","active":false,"typeId":"openai_compat","baseUrl":"https://api.x.ai/v1"}
```

**Doctor Output Example:**

```
  🩺 Providers Doctor
  ───────────────────────
  ollama — ok, model: found
    baseUrl: http://localhost:11434
    model: qwen3.5:4b
  openai — ok, model: found, probe: ok
    baseUrl: https://api.openai.com/v1
    model: gpt-4.1-mini
  xai — ok, model: found, probe: ok
    baseUrl: https://api.x.ai/v1
    model: grok-4-1-fast-reasoning
```

**JSON Example (providers doctor):**

```json
{
  "results": [
    {
      "id": "ollama",
      "ok": true,
      "model": "qwen3.5:4b",
      "baseUrl": "http://localhost:11434"
    },
    {
      "id": "openai",
      "ok": true,
      "model": "gpt-4.1-mini",
      "baseUrl": "https://api.openai.com/v1"
    },
    {
      "id": "xai",
      "ok": true,
      "model": "grok-4-1-fast-reasoning",
      "baseUrl": "https://api.x.ai/v1"
    }
  ]
}
```

**JSONL Example (providers doctor):**

```jsonl
{"type":"result","id":"ollama","ok":true,"model":"qwen3.5:4b","baseUrl":"http://localhost:11434"}
{"type":"result","id":"openai","ok":true,"model":"gpt-4.1-mini","baseUrl":"https://api.openai.com/v1"}
{"type":"result","id":"xai","ok":true,"model":"grok-4-1-fast-reasoning","baseUrl":"https://api.x.ai/v1"}
```

---

### `cache`

Manage response cache.

```bash
# Clear cache
errpilot cache clear
```

---

### `themes`

Manage color themes.

```bash
# List available themes
errpilot themes list

# List only custom themes
errpilot themes list --custom-only

# Set active theme
errpilot themes set neon

# Preview all themes
errpilot themes preview

# Export themes to file
errpilot themes export themes.json
errpilot themes export themes.json --only-custom

# Import themes from file
errpilot themes import themes.json
errpilot themes import themes.json --replace
errpilot themes import themes.json --replace-defaults
```

---

### `plugins`

Manage language plugins.

```bash
# List installed plugins
errpilot plugins list

# Inspect plugin runtime behavior
errpilot plugins-stats --section summary
errpilot plugins-stats --source cli-python --recent 25
errpilot plugins-stats --language javascript --matched false
errpilot plugins-stats --clear

# Inspect rollback snapshot/restore behavior
errpilot rollback --section summary
errpilot rollback --op restore --success false
errpilot rollback --source cli-python --recent 25
errpilot rollback --clear
```

`plugins-stats` tracks plugin match, return, and success rates by command/mode/source/language/plugin so you can validate plugin coverage in development and production-style runs.
`rollback` tracks extract/capture/restore operations, touched/restored/removed files, and rollback reliability trends.

---

### `prompts`

Manage prompt templates (list, show, search).

```bash
# List templates with metadata
errpilot prompts list

# Show a template
errpilot prompts show django

# Search by name/title/tags/summary
errpilot prompts search react

# Filter by tag or title-only
errpilot prompts search react --tag frontend
errpilot prompts search django --title-only

# Match tags only + list tags
errpilot prompts search react --tag-only
errpilot prompts list --tag-only python
errpilot prompts list --format plain
errpilot prompts list --sort tag-count
errpilot prompts list --format plain --no-header
errpilot prompts list --columns name,tags
errpilot prompts list --format markdown
errpilot prompts list --columns name,tags --format json
errpilot prompts list --format csv
errpilot prompts list --format markdown --no-header
errpilot prompts list --format csv --no-header
errpilot prompts list --format csv --columns name,tags --no-header
errpilot prompts show django --format markdown --columns name,summary,content
errpilot prompts tags
errpilot prompts tags --top 5
errpilot prompts tags --contains web
errpilot prompts tags --json --top 10
errpilot prompts tags --min-count 3
errpilot prompts tags --sort name
errpilot prompts tags --format plain
errpilot prompts tags --reverse
errpilot prompts tags --format plain --no-header
errpilot prompts tags --jsonl
errpilot prompts tags --group-by first-letter
errpilot prompts tags --group-by count-bucket
errpilot prompts tags --format markdown
errpilot prompts tags --format csv
errpilot prompts cache inspect
errpilot prompts cache inspect --format table
errpilot prompts cache inspect --format plain
errpilot prompts cache inspect --format jsonl
errpilot prompts cache inspect --format jsonl --no-header
errpilot prompts cache rebuild
errpilot prompts cache clear
```

---

## Provider Reliability Flags

Control request behavior with providers:

```bash
errpilot --timeout 45 --retries 2 --retry-backoff 0.5 "error message"
errpilot --provider-fallbacks openai,anthropic --no-provider-auto-fallback "error message"
```

| Flag | Description | Default |
|------|-------------|---------|
| `--timeout <seconds>` | Timeout per provider request | 30 |
| `--retries <n>` | Number of retries on failure | 1 |
| `--retry-backoff <seconds>` | Base backoff for exponential retry | 0.4 |
| `--provider-fallbacks <providers>` | Ordered provider failover chain (CSV/JSON list) | `[]` |
| `--provider-auto-fallback` / `--no-provider-auto-fallback` | Enable or disable auto fallback expansion (up to 3 other cloud providers with a configured key and model) | `true` |

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_PLUGINS_DIR` | Custom plugins directory |
| `ERRPILOT_NO_COLOR` | Disable colored output |
| `OPENAI_API_KEY` | OpenAI API key |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `GOOGLE_API_KEY` | Google AI API key |
| `MISTRAL_API_KEY` | Mistral API key |
| `OLLAMA_HOST` | Ollama host (default: http://localhost:11434) |
| `LMSTUDIO_HOST` | LM Studio host (default: http://localhost:1234) |

---

## Configuration

Configuration is stored in:
- **Linux:** `~/.config/errpilot/config.toml`
- **macOS:** `~/Library/Application Support/errpilot/config.toml`
- **Windows:** `~/AppData/Roaming/errpilot/config.toml`

### Default Configuration

```toml
provider = "ollama"
model = ""
ollama_host = "http://localhost:11434"
ollama_model = "mistral"
lmstudio_host = "http://localhost:1234"
lmstudio_model = ""
openai_key = ""
openai_model = "gpt-4.1-mini"
anthropic_key = ""
anthropic_model = ""
google_key = ""
google_model = ""
cache = true
cache_ttl_hours = 48
redact = true
theme = "neon"
request_timeout = 30
request_retries = 1
retry_backoff = 0.4
```

---

## Debug Output

```bash
errpilot --debug "TypeError: x is not a function"
```

Shows:
- Provider/model used
- Base URL
- Request attempts
- Timeout settings
- Request/response duration
- Cache hit/miss status

---

## CI/CD Integration

### GitHub Actions

```bash
# Output annotations for error locations
errpilot --ci "error message"
```

This outputs GitHub Actions workflow commands that annotate errors directly in the PR diff.

### JSON Output for Automation

```bash
errpilot --json "error" | jq '.meta.language'
```

JSON structure:
```json
{
  "meta": {
    "provider": "ollama",
    "model": "mistral",
    "language": "python",
    "duration_ms": 1234,
    "cached": false
  },
  "raw": "AI response text..."
}
```

---

## Plugin System

Python loads plugins dynamically from:
- Default: `./plugins/*.json` (relative to CLI package)
- Override: `ERRPILOT_PLUGINS_DIR=/path/to/plugins`

See [Plugins Guide](guides/plugins.md) for creating custom plugins.

---

## Examples

### Python Development

```bash
# Analyze pytest output
pytest tests/ 2>&1 | errpilot

# Fix with context
errpilot fix pytest-error.log --context src/ --include tests/conftest.py

# Run tests and auto-fix
errpilot run pytest && errpilot fix pytest-error.log --apply --test "pytest" --apply-rollback
```

### Rust Development

```bash
# Analyze cargo errors
cargo build 2>&1 | errpilot

# Fix with project context
errpilot fix cargo-error.log --context src/ --context Cargo.toml
```

### JavaScript/TypeScript

```bash
# Analyze npm errors
npm run build 2>&1 | errpilot

# Fix TypeScript errors
errpilot fix tsc-error.log --context src/
```

### Multi-language Project

```bash
# Batch analyze multiple error logs
errpilot batch logs/*.log --summary-only

# Project-wide improvements
errpilot fix project "Add better error handling and logging"
```

---

## Troubleshooting

### Provider not found

```bash
# Check configured provider
errpilot config get provider

# List available providers
errpilot providers list

# Test connectivity
errpilot providers doctor --probe
```

### Model not found

```bash
# List available models
errpilot providers doctor --all-models 100

# CI-friendly hints only
errpilot providers doctor --hint-only

# Set correct model
errpilot config set ollama_model llama2
```

### Cache issues

```bash
# Clear cache
errpilot cache clear

# Disable cache for single run
errpilot --no-cache "error"
```

### Permission errors on apply

```bash
# Check diff first
errpilot fix error.log --diff-only

# Check if applies cleanly
errpilot fix error.log --apply-check

# Apply manually
errpilot fix error.log --out fix.patch
git apply fix.patch
```
