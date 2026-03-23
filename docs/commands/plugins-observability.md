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

The `plugins-observability` command provides comprehensive visibility into language plugin execution across all runtime surfaces (Node CLI, Python CLI, VS Code extension). It tracks plugin matching behavior, context generation, and execution success rates for each supported programming language.

## Key Options

- `--section <all|summary|commands|modes|sources|languages|plugins|recent|top>` - Specify which observability section to display
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--language <name>` - Filter by resolved language (e.g., `javascript` includes `typescript` runs)
- `--plugin <id>` - Filter by plugin ID
- `--matched <true|false>` - Filter by whether a plugin matched
- `--returned <true|false>` - Filter by whether plugin returned context
- `--success <true|false>` - Filter by whether plugin execution succeeded
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all plugin observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate plugin statistics including:
- **total**: Total plugin operations recorded
- **matched**: Operations where a plugin matched the language
- **unmatched**: Operations with no matching plugin
- **matchRate**: Ratio of matched operations (0.0 - 1.0)
- **returned**: Operations where plugin returned context
- **empty**: Operations where plugin returned nothing
- **returnRate**: Ratio of operations that returned context
- **success**: Successful plugin executions
- **failed**: Failed plugin executions
- **successRate**: Plugin execution success rate
- **avgDurationMs**: Average plugin execution time in milliseconds
- **avgInputChars**: Average input error text length
- **avgOutputChars**: Average output context length
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **sources**: Number of unique runtime sources
- **languages**: Number of unique languages detected
- **plugins**: Number of unique plugins executed
- **lastSeen**: Timestamp of most recent plugin operation

### `commands`
Breakdown by command that triggered plugin execution, showing:
- Total operations per command
- Matched and returned counts
- Match rate and return rate
- Success and failure counts
- Success rate
- Average input/output characters
- Average duration in milliseconds

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`), with the same metrics as commands.

### `sources`
Breakdown by runtime source:
- **cli-node**: Node.js CLI
- **cli-python**: Python CLI
- **vscode**: VS Code extension
- Other custom sources

### `languages`
Breakdown by resolved language, showing plugin performance per language:
- Total operations
- Matched/returned counts and rates
- Success rate
- Average metrics

Note: TypeScript errors are resolved to the `javascript` plugin.

### `plugins`
Breakdown by plugin ID, showing performance metrics for each language plugin.

### `recent`
Lists the most recent plugin operations with full details:
- Timestamp
- Command and mode
- Source identifier
- Original language detected
- Resolved language (after mapping)
- Plugin ID and name
- Matched flag (whether plugin was found)
- Returned flag (whether context was generated)
- Success flag (whether execution succeeded)
- Input characters (error text length)
- Output characters (context length)
- Duration in milliseconds
- Error message (if failed)

### `top`
Shows the top commands, languages, plugins, and sources ranked by total operations.

## Features

### Supported Language Plugins

Errpilot includes plugins for 13 programming languages:

| Plugin ID | Language | Aliases |
|-----------|----------|---------|
| `python` | Python | - |
| `javascript` | JavaScript | `typescript` |
| `rust` | Rust | - |
| `go` | Go | - |
| `php` | PHP | - |
| `csharp` | C# | - |
| `c` | C | - |
| `cpp` | C++ | - |
| `ruby` | Ruby | - |
| `java` | Java | - |
| `dart` | Dart | - |
| `kotlin` | Kotlin | - |
| `swift` | Swift | - |

### Language Resolution

The system automatically resolves language aliases:
- **typescript** → `javascript` plugin
- All other languages use their exact name

### Plugin Execution Flow

1. **Language Detection**: Error text is analyzed to detect programming language
2. **Plugin Lookup**: Find plugin for detected/resolved language
3. **Plugin Execution**: Run language-specific analysis
4. **Context Generation**: Plugin returns specialized context or null
5. **Recording**: Operation metrics recorded in history

### Match/Return/Success Tracking

Three key metrics track plugin behavior:

| Metric | Description |
|--------|-------------|
| `matched` | Plugin found for the detected language |
| `returned` | Plugin returned non-empty context |
| `success` | Plugin executed without errors |

### Comprehensive Filtering

Filter by any combination of:
- **Command**: Specific command name
- **Mode**: Operation mode
- **Source**: Runtime source (cli-node, cli-python, vscode)
- **Language**: Resolved language (javascript includes typescript)
- **Plugin**: Specific plugin ID
- **Matched**: Whether plugin matched
- **Returned**: Whether context was returned
- **Success**: Whether execution succeeded

### History Management

- Stores up to 1,000 plugin operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Plugin Health
```bash
# Get overall plugin statistics
errpilot plugins-observability --section summary
```

### Analyze Language Coverage
```bash
# View plugin performance by language
errpilot plugins-observability --section languages
```

### Debug VS Code Plugin Behavior
```bash
# Filter to VS Code extension only
errpilot plugins-observability --source vscode --section recent
```

### Track JavaScript/TypeScript Activity
```bash
# View all JavaScript plugin runs (includes TypeScript)
errpilot plugins-observability --language javascript --section recent
```

### Find Unmatched Errors
```bash
# View operations where no plugin matched
errpilot plugins-observability --matched false --section recent
```

### Identify Low-Return Plugins
```bash
# See which plugins match but don't return context
errpilot plugins-observability --matched true --returned false --section plugins
```

### Export for Analysis
```bash
# Export full plugin data as JSON
errpilot plugins-observability --json > plugin-metrics.json
```

## Recorded Metrics

Each plugin operation records:

| Metric | Description |
|--------|-------------|
| `command` | Command that triggered plugin |
| `mode` | Operation mode |
| `source` | Runtime source identifier |
| `language` | Original detected language |
| `resolvedLanguage` | Language after alias resolution |
| `pluginId` | Plugin identifier (empty if no match) |
| `pluginName` | Plugin display name |
| `matched` | Whether plugin was found (boolean) |
| `returned` | Whether context was returned (boolean) |
| `success` | Whether execution succeeded (boolean) |
| `inputChars` | Input error text length |
| `outputChars` | Output context length |
| `durationMs` | Execution duration in milliseconds |
| `error` | Error message (if failed) |

## Plugin API

### `runPlugin(language, errorText, options)`

Execute a language plugin:

```javascript
const context = runPlugin('python', 'TypeError: unsupported operand', {
  command: 'analyze',
  mode: 'analyze',
  source: 'cli-node',
  record: true,
});
```

Returns:
- **string**: Plugin-generated context (if matched and returned)
- **null**: No plugin found or plugin returned empty

### `getPlugin(language)`

Get plugin metadata and analyzer:

```javascript
const plugin = getPlugin('python');
// Returns: { meta: { language: 'python', name: 'Python' }, analyze: Function }
```

### `listPlugins()`

List all available plugins:

```javascript
const plugins = listPlugins();
// Returns: [{ language: 'python', name: 'Python' }, ...]
```

## Storage

Plugin observability data is stored in:
- **Default**: `~/.errpilot/plugins-history.json`
- **Override**: Set `ERRPILOT_PLUGINS_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_PLUGINS_HISTORY_FILE` | Custom path for plugin history file |

## Related Commands

- [`errpilot plugins`](plugins.md) - List installed plugins
- [`errpilot`](analyze.md) - Run analysis (triggers plugins)
- [`errpilot fix`](fix.md) - Run fix flow (triggers plugins)
