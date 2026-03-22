# `errpilot memory` — Memory Runtime and Team Fix History

Build and use adapter-based Memory context for `analyze` and `fix`, plus manage team fix outcomes.

## Synopsis

```bash
# Node CLI
errpilot memory stats
errpilot memory sources
errpilot memory search "TypeError undefined" --top-k 8
errpilot memory suggest --for "SEV1 production 5xx rollback" --env prod
errpilot memory record --signature "TypeError undefined" --outcome accepted --summary "added null guard"

# Python CLI
/opt/homebrew/bin/python3.11 -m errpilot.cli memory stats
/opt/homebrew/bin/python3.11 -m errpilot.cli memory sources
```

## Runtime Model

Memory now follows the same runtime pattern as Skills and RAG:

- `errpilot-builtin-memory` adapter with built-in accepted/rejected memory patterns
- workspace/global adapters (`.errpilot`, `.codex`, `.claude`, `.vscode`)
- optional custom adapters from config (`memoryCustomPaths` / `memory_custom_paths`)
- environment-aware ranking (`auto|dev|prod`) and mode-aware scoring (`analyze|fix`)
- prompt context injection with source-attributed matches and acceptance stats

## Subcommands

### `errpilot memory stats`

Show memory acceptance stats.

```bash
errpilot memory stats
errpilot memory stats --json
```

### `errpilot memory search <query...>`

Find similar fixes from detected memory adapters.

```bash
errpilot memory search "cannot read property undefined"
errpilot memory search "rollback 5xx" --top-k 10 --env prod
errpilot memory search "module not found" --json
```

Options:

- `-k, --top-k <n>` number of results (default: `5`)
- `--env <auto|dev|prod>` memory environment mode
- `--json` JSON output

### `errpilot memory suggest`

Search matches plus recommendations.

```bash
errpilot memory suggest --for "TypeError undefined is not a function"
errpilot memory suggest --for "SEV1 rollback" --top-k 8 --env prod --json
```

Options:

- `--for <error>` query text (required)
- `-k, --top-k <n>` number of results (default: `5`)
- `--env <auto|dev|prod>` memory environment mode
- `--recommend/--no-recommend` include recommendations
- `--json` JSON output

### `errpilot memory record`

Record an accepted or rejected outcome.

```bash
errpilot memory record \
  --signature "TypeError undefined" \
  --outcome accepted \
  --summary "added null guard" \
  --language javascript \
  --provider openai \
  --model gpt-4.1-mini
```

### `errpilot memory sources`

List detected memory adapters and entry coverage.

```bash
errpilot memory sources
errpilot memory sources --json
```

## Analyze/Fix Integration

Memory context can be injected during `analyze`, `fix`, and `run`.

### Node CLI flags

- `--memory/--no-memory`
- `--memory-top-k <n>`
- `--memory-max-chars <n>`
- `--memory-env <auto|dev|prod>`

### Python CLI flags

- `--memory/--no-memory`
- `--memory-top-k <n>`
- `--memory-max-chars <n>`
- `--memory-env <auto|dev|prod>`

## Configuration

### Node config keys

- `memoryEnabled` (default `true`)
- `memoryTopK` (default `5`)
- `memoryMaxChars` (default `2400`)
- `memoryEnvironment` (default `auto`)
- `memoryCustomPaths` (default `[]`)
- `memoryMaxEntries` (default `1200`)

### Python config keys

- `memory_enabled` (default `True`)
- `memory_top_k` (default `5`)
- `memory_max_chars` (default `2400`)
- `memory_environment` (default `auto`)
- `memory_custom_paths` (default `[]`)
- `memory_max_entries` (default `1200`)

## VS Code Settings

- `errpilot.teamMemoryEnabled`
- `errpilot.memoryTopK`
- `errpilot.memoryMaxChars`
- `errpilot.memoryEnvironment`
- `errpilot.memoryCustomPaths`
