# `errpilot plugins-observability`

Inspect and manage plugin runtime observability history.

## Synopsis

```bash
errpilot plugins-observability
errpilot plugins-observability --section summary
errpilot plugins-observability --section recent --recent 25
errpilot plugins-observability --language javascript --source vscode
errpilot plugins-observability --plugin python --matched true
errpilot plugins-observability --clear
errpilot plugins-observability --json
```

## Description

`plugins-observability` shows how plugin matching behaves at runtime across Node CLI, Python CLI, and VS Code extension runs. It tracks whether a plugin matched, whether it returned context, and whether execution succeeded.

This is useful for:
- Verifying plugin coverage by language
- Finding high-miss or low-return plugin paths
- Checking which runtime surface is producing plugin events (`cli-node`, `cli-python`, `vscode`)

## Key Options

- `--section <all|summary|commands|modes|sources|languages|plugins|recent|top>` - Choose output section
- `--command <name>` - Filter by command (`analyze`, `fix`, etc.)
- `--mode <name>` - Filter by mode
- `--source <name>` - Filter by source identifier
- `--language <name>` - Filter by resolved language (for example `typescript` runs resolve to `javascript`)
- `--plugin <id>` - Filter by plugin id
- `--matched <true|false>` - Filter by whether a plugin matched
- `--returned <true|false>` - Filter by whether plugin context was returned
- `--success <true|false>` - Filter by whether plugin execution succeeded
- `--top <n>` - Top rows for ranking sections (default: 5)
- `--recent <n>` - Number of recent events (default: 20)
- `--clear` - Clear plugin observability history before rendering
- `--json` - Output JSON

## Sections

- `summary`: Aggregate totals, rates, and averages
- `commands`: Breakdown by command
- `modes`: Breakdown by mode
- `sources`: Breakdown by source (`cli-node`, `cli-python`, `vscode`, etc.)
- `languages`: Breakdown by resolved language
- `plugins`: Breakdown by plugin id
- `recent`: Most recent plugin events
- `top`: Top commands, languages, plugins, and sources
- `all`: Complete snapshot (default)

## Recorded Fields

Each event captures:
- Timestamp (`ts`)
- Command and mode
- Source
- Raw and resolved language
- Plugin id and plugin name
- Match/return/success booleans
- Input/output character counts
- Duration in milliseconds
- Error message (if any)

## Examples

```bash
# High-level plugin health
errpilot plugins-observability --section summary

# See plugin behavior from VS Code only
errpilot plugins-observability --source vscode --section recent

# See resolved JavaScript activity (includes TypeScript runs)
errpilot plugins-observability --language javascript --section languages

# Find unmatched plugin runs
errpilot plugins-observability --matched false --section recent
```

## Related Commands

- `errpilot plugins` - List installed plugins
- `errpilot` - Run analysis and trigger plugin execution
- `errpilot fix` - Run fix flow and trigger plugin execution
