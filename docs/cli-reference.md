# CLI Reference

**Complete command-line reference for ErrPilot.**

---

## Table of Contents

- [Main Command](#main-command)
- [Global Options](#global-options)
- [Subcommands](#subcommands)
- [Output Options](#output-options)
- [Themes](#themes)

---

## Main Command

```bash
errpilot [options] [error...]
```

Analyzes an error message and provides plain-English explanations with fix suggestions.

### Help UX (Node + Python Parity)

ErrPilot now renders a **unified themed help UI** for both CLIs:

- `errpilot -h` and `errpilot --help` use rounded-box sections
- Subcommand help is also themed, for example:
  - `errpilot fix -h`
  - `errpilot pilot -h`
  - `errpilot prompts cache -h`
- Help rows use curated command descriptions for nested paths (not generic placeholders)

```bash
# Root help
errpilot -h

# Subcommand help
errpilot fix -h
errpilot pilot -h
errpilot prompts cache -h
```

### Basic Usage

```bash
# Pass error as argument
errpilot "TypeError: unsupported operand type(s)"

# Pipe from stdin
python app.py 2>&1 | errpilot

# With provider override
errpilot --provider openai --model gpt-4.1-mini "error"
```

---

## Global Options

### Provider Options

| Option | Description |
|--------|-------------|
| `-p, --provider <provider>` | LLM provider (ollama, lmstudio, openai, anthropic, google, mistral, deepseek, xai, alibaba, kimi, zai, nvidia, meta-llama, meta, nemotron, openai-compatible, groq, together, fireworks, deepinfra, openrouter, cerebras, sambanova, azure, perplexity, ai21, cohere, huggingface, bedrock, chutes) |
| `-m, --model <model>` | LLM model name |
| `--api-key <key>` | Override API key for the selected provider |
| `--base-url <url>` | Override API base URL for the selected provider |
| `--provider-fallbacks <providers>` | Ordered fallback providers to try when the primary provider fails (Node: variadic, Python: CSV/JSON list) |
| `--provider-auto-fallback` / `--no-provider-auto-fallback` | Enable or disable automatic fallback expansion (up to 3 other cloud providers with a configured key and model) |

### Context Options

| Option | Description |
|--------|-------------|
| `--context <path...>` | Extra file(s) or project root for context |
| `--context-lines <n>` | Max lines per snippet for context |
| `--context-max-files <n>` | Max files to include for context |
| `--context-max-bytes <bytes>` | Max file size (bytes) for full context |

### Output Options

| Option | Description |
|--------|-------------|
| `--json` | Output structured JSON |
| `--raw` | Output raw LLM response without formatting |
| `--compact` | Compact output (minimal lines) |
| `--no-highlight` | Disable syntax highlighting (Node: token-based; Python: heuristic line tinting) |
| `--debug` | Print safe request metadata |
| `--prompt <name>` | Force a prompt template name |
| `--security` | Focus on defensive security hardening |
| `--no-color` | Disable color output |
| `--theme <name>` | Color theme (neon, mono, ocean, terminal-green, sunset) |

### Cache Options

| Option | Description |
|--------|-------------|
| `--no-cache` | Disable response cache |
| `--cache-ttl <hours>` | Cache TTL in hours |

### Redaction Options

| Option | Description |
|--------|-------------|
| `--no-redact` | Disable secret redaction |
| `--redact-emails` | Redact emails as well |

### CI Options

| Option | Description |
|--------|-------------|
| `--ci` | Emit CI-native annotations and set exit code |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |
| `--dry-run` | No-op (for CI smoke checks) |

### Quickstart

| Option | Description |
|--------|-------------|
| `--quickstart` | Run self-diagnostic and sample analysis |

### Help

| Option | Description |
|--------|-------------|
| `-v, --version` | Show version number |
| `-h, --help` | Display themed boxed help with curated command descriptions |

---

## Subcommands

All command groups and nested command paths include polished help descriptions in `-h` output.

### `errpilot run <command...>`

Execute a command and analyze any errors.

```bash
errpilot run npm test
errpilot run python app.py
errpilot run --ci cargo build
```

**Options:** Same as global options plus `--ci` / `--ci-provider` for CI-native annotations.

See [Run Command](commands/run.md) for details.

---

### `errpilot fix [logFile]`

Generate patched code and a unified diff from an error log.

```bash
errpilot fix error.log
errpilot fix --stdin < error.log
errpilot fix error.log --apply --test npm test
```

**Options:**

| Option | Description |
|--------|-------------|
| `--log <file>` | Error log file |
| `--stdin` | Read error log from stdin |
| `--block <index>` | Which error block to use (0-based) |
| `--max-blocks <n>` | Max error blocks to detect |
| `--max-lines-per-block <n>` | Max lines per error block |
| `--context-lines <n>` | Context lines around the error line |
| `--max-files <n>` | Max files to include for patching |
| `--max-file-bytes <bytes>` | Max file size for full context |
| `--full-file` | Always include full file content |
| `--snippet` | Always include snippets only |
| `--include <path...>` | Extra files to include as context |
| `--out <file>` | Write output to a file |
| `--diff-only` | Only output the diff section |
| `--code-only` | Only output patched code section |
| `--apply` | Apply the diff to the working tree |
| `--apply-check` | Validate the diff applies cleanly |
| `--apply-stage` | Auto-stage changes after applying |
| `--apply-backup [file]` | Save diff to a file before applying |
| `--apply-rollback` | Revert applied changes if tests fail |
| `--test <command...>` | Run tests after patch generation |
| `--tui` | Interactive Fix Review (select hunks, apply) |

**Project Mode (`fix pwd`)**:

```bash
errpilot fix pwd --file src/index.js --goal "Fix runtime crash"
errpilot fix pwd --dir src --discover --security
```

Additional options:

| Option | Description |
|--------|-------------|
| `--file <path...>` | Files to include |
| `--dir <path...>` | Directories to include |
| `--discover, -d` | Auto-discover files under project root |
| `--exclude <path...>` | Exclude directories/files by name |
| `--goal <text>` | Describe goal/problem |
| `--security` | Focus on defensive security hardening |

See [Fix Command](commands/fix.md) for details.

---

### `errpilot check <logs...>`

CI guardrails: fail when critical errors remain.

```bash
errpilot check build.log --severity critical --ci
```

See [Check Command](commands/check.md) for details.

---

### `errpilot config`

Manage configuration values.

```bash
# Set a value
errpilot config set provider openai

# Get a value
errpilot config get provider

# List all values
errpilot config list

# Reset to defaults
errpilot config reset
```

**Subcommands:**

| Command | Description |
|---------|-------------|
| `config set <key> <value>` | Set a config value |
| `config get <key>` | Get a config value |
| `config list` | List all config values |
| `config reset` | Reset all configuration |

See [Config Command](commands/config.md) for details.

---

### `errpilot providers`

List and inspect supported providers.

```bash
errpilot providers
errpilot providers --details
errpilot providers --active
errpilot providers --json
errpilot providers --perf
errpilot providers --hint-only --missing
errpilot providers --jsonl
errpilot providers --hint-only --jsonl --missing
```

**JSONL Example (providers list):**

```jsonl
{"type":"provider","id":"ollama","label":"Ollama","active":true,"typeId":"ollama","baseUrl":"http://localhost:11434"}
{"type":"provider","id":"openai","label":"OpenAI","active":false,"typeId":"openai_compat","baseUrl":"https://api.openai.com/v1"}
{"type":"provider","id":"xai","label":"xAI (Grok)","active":false,"typeId":"openai_compat","baseUrl":"https://api.x.ai/v1"}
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

**Options:**

| Option | Description |
|--------|-------------|
| `--provider <id>` | Show details for a provider id |
| `--active` | Show only the active provider |
| `--json` | Output JSON |
| `--jsonl` | Output JSON Lines |
| `--hint-only` | Output missing-key hints only (includes `baseUrl`/`host` in JSON/JSONL) |
| `--env` | Print export lines for provider API keys |
| `--missing` | Show only providers missing API keys |
| `--details` | Include all fields |
| `--perf` | Include provider performance metrics |

#### `errpilot providers doctor`

Check provider connectivity and model availability.

```bash
errpilot providers doctor
errpilot providers doctor --active
errpilot providers doctor --provider openai --model gpt-4.1-mini
errpilot providers doctor --timeout 8000
errpilot providers doctor --probe
errpilot providers doctor --latency
errpilot providers doctor --hint-only
errpilot providers doctor --doctor-all
errpilot providers doctor --all-models
errpilot providers doctor --all-models 100
errpilot providers doctor --hint-only --json
errpilot providers doctor --latency --json
errpilot providers doctor --latency --json --hint-only
errpilot providers doctor --hint-only --jsonl
errpilot providers doctor --hint-only --jsonl --auto
errpilot providers doctor --json
```

**JSONL Example (providers doctor):**

```jsonl
{"type":"result","id":"ollama","ok":true,"model":"qwen3.5:4b","baseUrl":"http://localhost:11434"}
{"type":"result","id":"openai","ok":true,"model":"gpt-4.1-mini","baseUrl":"https://api.openai.com/v1"}
{"type":"result","id":"xai","ok":true,"model":"grok-4-1-fast-reasoning","baseUrl":"https://api.x.ai/v1"}
```

**Example Output:**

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

**Options:**

| Option | Description |
|--------|-------------|
| `--provider <id>` | Check a specific provider id |
| `--active` | Check only the active provider |
| `--model <name>` | Override model for checks |
| `--timeout <ms>` | Request timeout in ms |
| `--probe` | Send a tiny completion to validate auth + model |
| `--latency` | Show latency timing in output |
| `--hint-only` | Print only actionable hints (CI-friendly, includes `baseUrl`/`host` in JSON/JSONL) |
| `--doctor-all` | Check all providers (alias) |
| `--all-models [limit]` | Print available model list |
| `--json` | Output JSON |
| `--jsonl` | Output JSON Lines |

See [Providers Command](commands/providers.md) for details.

---

### `errpilot diff-intel [diffFile]`

Analyze unified diffs for risk hotspots and hunk-level intelligence.

```bash
errpilot diff-intel patch.diff
git diff | errpilot diff-intel --stdin
errpilot diff-intel patch.diff --risk high --top 10 --json
```

**Options:**

| Option | Description |
|--------|-------------|
| `--stdin` | Read diff input from stdin |
| `--risk <all\|high\|medium\|low>` | Filter rendered hotspots by risk |
| `--top <n>` | Limit displayed hotspot rows |
| `--json` | Output JSON payload |

See [Diff Intel Command](commands/diff-intel.md) for details.

---

### `errpilot metrics`

Inspect local observability metrics for provider performance and command execution.

```bash
errpilot metrics
errpilot metrics --section summary
errpilot metrics --section providers --top 10
errpilot metrics --provider openai --command fix --json
errpilot metrics --clear
```

**Options:**

| Option | Description |
|--------|-------------|
| `--section <all\|summary\|providers\|commands\|top>` | Restrict output to one section |
| `--top <n>` | Top rows for list sections |
| `--provider <name>` | Filter provider rows by name |
| `--command <name>` | Filter command rows by name |
| `--json` | Output JSON |
| `--clear` | Clear metrics after printing |

See [Metrics Command](commands/metrics.md) for details.

---

### `errpilot cache`

Manage the response cache.

```bash
errpilot cache clear
```

**Subcommands:**

| Command | Description |
|---------|-------------|
| `cache clear` | Clear the response cache |

See [Cache Command](commands/cache.md) for details.

---

### `errpilot diagnose`

Run a quick environment and provider diagnostic.

```bash
errpilot diagnose
```

Shows Node version, platform, provider, model, and connectivity status.

See [Diagnose Command](commands/diagnose.md) for details.

---

### `errpilot themes`

Manage color themes.

```bash
errpilot themes list
errpilot themes list --custom-only
errpilot themes export themes.json
errpilot themes export themes.json --only-custom
errpilot themes import themes.json
errpilot themes import themes.json --replace
errpilot themes import themes.json --replace-defaults
errpilot themes import themes.json --replace-defaults --set-active my-theme
errpilot themes preview
errpilot themes preview --active
errpilot themes template theme-template.json
errpilot themes validate themes.json
errpilot themes validate themes.json --strict
```

**Subcommands:**

| Command | Description |
|---------|-------------|
| `themes list` | List available themes |
| `themes export <file>` | Export themes to a JSON file |
| `themes import <file>` | Import custom themes from a JSON file |
| `themes preview` | Preview all themes in the terminal |
| `themes template [file]` | Generate a sample theme JSON template |
| `themes validate <file>` | Validate a theme JSON file |

**Options:**

| Option | Description |
|--------|-------------|
| `--custom-only` | List/export only custom themes |
| `--replace` | Replace all existing custom themes |
| `--replace-defaults` | Use imported themes as the only available themes |
| `--set-active <name>` | Set active theme after import |
| `--strict` | Fail if unknown keys are present |
| `--active` | Preview only the active theme |

See [Themes Command](commands/themes.md) for details.

---

### `errpilot plugins`

List available language plugins.

```bash
errpilot plugins
```

Shows all installed plugins for enhanced error analysis.

See [Plugins Command](commands/plugins.md) for details.

---

### `errpilot plugins-stats`

Inspect and manage plugin runtime observability history.

```bash
errpilot plugins-stats
errpilot plugins-stats --section summary
errpilot plugins-stats --source vscode --section recent
errpilot plugins-stats --language javascript --matched true
errpilot plugins-stats --clear
```

**Options:**

| Option | Description |
|--------|-------------|
| `--section <all\|summary\|commands\|modes\|sources\|languages\|plugins\|recent\|top>` | Restrict output to one section |
| `--command <name>` | Filter by command |
| `--mode <mode>` | Filter by mode |
| `--source <name>` | Filter by source (`cli-node`, `cli-python`, `vscode`) |
| `--language <name>` | Filter by resolved language |
| `--plugin <id>` | Filter by plugin id |
| `--matched <true\|false>` | Filter by plugin match result |
| `--returned <true\|false>` | Filter by plugin return result |
| `--success <true\|false>` | Filter by plugin execution success |
| `--top <n>` | Top rows for ranking sections |
| `--recent <n>` | Number of recent events |
| `--json` | Output JSON |
| `--clear` | Clear plugin history before snapshot |

See [Plugins Observability Command](commands/plugins-stats.md) for details.

---

### `errpilot rollback`

Inspect and manage rollback extraction/snapshot/restore observability history.

```bash
errpilot rollback
errpilot rollback --section summary
errpilot rollback --op restore --source vscode
errpilot rollback --success false --section recent
errpilot rollback --clear
```

**Options:**

| Option | Description |
|--------|-------------|
| `--section <all\|summary\|operations\|commands\|modes\|sources\|recent\|top>` | Restrict output to one section |
| `--op <extract\|capture\|restore>` | Filter by rollback operation |
| `--command <name>` | Filter by command |
| `--mode <mode>` | Filter by mode |
| `--source <name>` | Filter by source (`cli-node`, `cli-python`, `vscode`) |
| `--success <true\|false>` | Filter by operation success |
| `--unstage <true\|false>` | Filter by restore unstage flag |
| `--top <n>` | Top rows for ranking sections |
| `--recent <n>` | Number of recent events |
| `--json` | Output JSON |
| `--clear` | Clear rollback history before snapshot |

See [Rollback Observability Command](commands/rollback.md) for details.

---

### `errpilot prompts`

List, search, and inspect prompt templates.

```bash
errpilot prompts list
errpilot prompts show django
errpilot prompts search react
errpilot prompts search react --tag frontend
errpilot prompts search django --title-only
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

See [Prompt Templates Command](commands/prompts.md) for details.

---

### `errpilot batch <inputs...>`

Analyze multiple error logs and summarize.

```bash
errpilot batch build.log test.log
errpilot batch build.log --summary-only
errpilot batch build.log --json
errpilot batch - --ci
```

**Options:**

| Option | Description |
|--------|-------------|
| `-p, --provider <provider>` | LLM provider |
| `-m, --model <model>` | LLM model name |
| `--api-key <key>` | Override API key |
| `--base-url <url>` | Override API base URL |
| `--provider-fallbacks <providers>` | Ordered fallback providers to try if the primary provider fails |
| `--provider-auto-fallback` / `--no-provider-auto-fallback` | Enable or disable automatic fallback expansion (up to 3 other cloud providers with a configured key and model) |
| `--json` | Output structured JSON |
| `--raw` | Output raw LLM responses only |
| `--summary-only` | Only output summary |
| `--max-errors <n>` | Max errors to analyze |
| `--no-cache` | Disable response cache |
| `--cache-ttl <hours>` | Cache TTL in hours |
| `--no-redact` | Disable secret redaction |
| `--redact-emails` | Redact emails as well |
| `--no-color` | Disable color output |
| `--compact` | Compact output |
| `--no-highlight` | Disable syntax highlighting |
| `--theme <name>` | Color theme |
| `--ci` | Emit CI-native annotations |
| `--ci-provider <provider>` | CI emitter override (`auto`, `github`, `gitlab`, `azure`, `teamcity`, `generic`) |

See [Batch Command](commands/batch.md) for details.

---

## Output Options

### JSON Output

```bash
errpilot --json "error"
errpilot fix error.log --json
```

Returns structured JSON with analysis results.

### Raw Output

```bash
errpilot --raw "error"
```

Returns the raw LLM response without formatting.

### CI Mode

```bash
errpilot --ci "error"
errpilot run --ci npm test
```

Emits CI-native annotations and sets exit code on errors.

---

## Themes

### Built-in Themes

| Theme | Description |
|-------|-------------|
| `neon` | Default theme with bright colors |
| `mono` | Monochrome/grayscale theme |
| `ocean` | Blue/green ocean-inspired colors |
| `terminal-green` | Classic terminal green |
| `sunset` | Warm orange/red sunset colors |

### Using Themes

```bash
# Set default theme
errpilot config set theme ocean

# Override per command
errpilot --theme sunset "error"

# Preview all themes
errpilot themes preview
```

See [Themes Command](commands/themes.md) for creating custom themes.

---

## Examples

### Basic Analysis

```bash
# Simple error analysis
errpilot "TypeError: x is not a function"

# With specific provider
errpilot --provider openai --model gpt-4.1-mini "error"
```

### Run and Analyze

```bash
# Run tests and analyze failures
errpilot run npm test

# CI mode with annotations
errpilot run --ci cargo test
```

### Fix Mode

```bash
# Generate fix from log
errpilot fix error.log

# Apply fix and run tests
errpilot fix error.log --apply --test npm test

# With rollback on test failure
errpilot fix error.log --apply --test npm test --apply-rollback

# Interactive Fix Review (TUI)
errpilot fix error.log --tui

# Live Fix (watch a log and refresh diff automatically)
errpilot fix error.log --watch

# Live Fix with safe auto-apply for tiny changes
errpilot fix error.log --watch --auto-apply-safe --auto-apply-max-lines 8
```

### Batch Processing

```bash
# Analyze multiple logs
errpilot batch build.log test.log

# Summary only
errpilot batch build.log --summary-only
```

### CI Guardrails

```bash
# Fail CI if critical errors remain
errpilot check build.log --severity critical --ci
```

---

## Exit Codes

| Code | Description |
|------|-------------|
| `0` | Success (no error or analysis completed) |
| `1` | Error analysis completed with errors (CI mode) or command failed |

---

## Next Steps

- [Getting Started](getting-started.md) — Installation and quick start
- [Configuration](configuration.md) — Complete configuration reference
- [Command Guides](#subcommands) — Detailed command documentation

---

<div align="center">

**Need more details?** Check out the [command-specific guides](#subcommands) 🚀

</div>
