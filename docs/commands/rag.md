# `errpilot rag` — RAG Runtime and Indexes

Build, query, and inspect ErrPilot RAG adapters used for grounded context in `analyze` and `fix`.

## Synopsis

```bash
# Node CLI
errpilot rag build --path docs README.md
errpilot rag query "TypeError undefined null"
errpilot rag stats
errpilot rag sources

# Python CLI
/opt/homebrew/bin/python3.11 -m errpilot.cli rag build --path docs README.md
/opt/homebrew/bin/python3.11 -m errpilot.cli rag query "TypeError undefined null"
```

## Runtime Model

ErrPilot RAG now follows the same adapter pattern as skills:

- `errpilot-builtin-rag` adapter with built-in dev/prod operational guidance
- workspace and global index adapters (ErrPilot/Codex/Claude)
- optional VS Code adapter via `.vscode/rag.json`
- optional custom adapters via config (`ragCustomPaths` / `rag_custom_paths`)
- environment-aware ranking (`auto|dev|prod`) and mode-aware boost (`analyze|fix`)

## Subcommands

### `errpilot rag build`

Builds `.errpilot/rag-index.json` from selected paths.

```bash
errpilot rag build
errpilot rag build --path docs README.md runbooks
errpilot rag build --max-files 800
```

Options:

- `--path <path...>` paths to index (default: `docs`, `README.md`, `runbooks`)
- `--max-files <n>` max scanned files (default: `500`)

### `errpilot rag query <text...>`

Queries the local workspace index.

```bash
errpilot rag query "TypeError undefined null" --top-k 6
errpilot rag query "rollback trigger" --json
```

Options:

- `-k, --top-k <n>` number of hits (default: `4`)
- `--json` JSON output

### `errpilot rag stats`

Shows local index status and source summary.

```bash
errpilot rag stats
errpilot rag stats --json
```

### `errpilot rag sources`

Lists detected RAG adapters and their index coverage.

```bash
errpilot rag sources
errpilot rag sources --json
```

## Analyze/Fix Integration

RAG context can be injected during `analyze`, `fix`, and `run`.

### Node CLI flags

- `--rag` enable RAG context
- `--rag-top-k <n>` citation count
- `--rag-max-chars <n>` context size cap
- `--rag-env <auto|dev|prod>` environment mode

### Python CLI flags

- `--rag/--no-rag`
- `--rag-top-k <n>`
- `--rag-max-chars <n>`
- `--rag-env <auto|dev|prod>`

## Configuration

### Node config keys

- `ragEnabled` (default `false`)
- `ragTopK` (default `4`)
- `ragMaxChars` (default `3500`)
- `ragEnvironment` (default `auto`)
- `ragAutoBuild` (default `true`)
- `ragPaths` (default `['docs','README.md','runbooks']`)
- `ragCustomPaths` (default `[]`)

### Python config keys

- `rag_enabled` (default `False`)
- `rag_top_k` (default `4`)
- `rag_max_chars` (default `3500`)
- `rag_environment` (default `auto`)
- `rag_auto_build` (default `True`)
- `rag_paths` (default `['docs','README.md','runbooks']`)
- `rag_custom_paths` (default `[]`)

## VS Code Settings

- `errpilot.ragEnabled`
- `errpilot.ragTopK`
- `errpilot.ragMaxChars`
- `errpilot.ragEnvironment`
- `errpilot.ragAutoBuild`
- `errpilot.ragCustomPaths`

## Notes

- Workspace index auto-build can occur at runtime when `ragAutoBuild` is enabled and the workspace index is missing.
- The `query` subcommand reads the local workspace index; adapter blending is applied in analyze/fix runtime context.
