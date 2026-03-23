# `errpilot context-observability`

Inspect and manage context builder observability history.

## Synopsis

```bash
errpilot context-observability
errpilot context-observability --section summary
errpilot context-observability --section recent --recent 25
errpilot context-observability --strategy directories
errpilot context-observability --success false
errpilot context-observability --clear
errpilot context-observability --json
```

## Description

The `context-observability` command provides comprehensive visibility into context building operations for analyze/fix workflows. It tracks how files and directories are collected, processed, and included in context, with detailed metrics on file inclusion strategies, sizing, and success rates.

## Key Options

- `--section <all|summary|commands|modes|sources|strategies|recent|top>` - Specify which observability section to display
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--strategy <name>` - Filter by context building strategy
- `--success <true|false>` - Filter by success outcome
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all context observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate context building statistics including:
- **total**: Total context operations recorded
- **success**: Number of successful operations
- **failed**: Number of failed operations
- **successRate**: Overall success rate (0.0 - 1.0)
- **totalFilesIncluded**: Total files included across all operations
- **totalMissing**: Total missing files/directories
- **totalBytes**: Total bytes collected across all operations
- **avgFilesPerRun**: Average files included per operation
- **avgMissingPerRun**: Average missing items per operation
- **avgBytesPerRun**: Average bytes collected per operation
- **avgDurationMs**: Average operation duration in milliseconds
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **sources**: Number of unique sources tracked
- **strategies**: Number of unique strategies tracked
- **lastSeen**: Timestamp of most recent operation

### `commands`
Breakdown by command that built context, showing:
- Total operations per command
- Success and failure counts
- Success rate
- Average files included per run
- Average missing items per run
- Average bytes per run
- Average duration in milliseconds

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`, `maintenance`), with the same metrics as commands.

### `sources`
Breakdown by source identifier (e.g., `cli-node`, `cli-python`, `vscode-extension`).

### `strategies`
Breakdown by context building strategy:
- **none**: No paths provided for context
- **files**: Only individual files provided
- **directories**: Only directories provided (expanded to files)
- **mixed**: Combination of files and directories

Each shows operation counts, success rates, and sizing metrics.

### `recent`
Lists the most recent context operations with full details:
- Timestamp
- Command and mode
- Source identifier
- Strategy used
- Path count (input paths provided)
- Root count (directories expanded)
- Files included count
- Missing files count
- Total bytes collected
- Average bytes per file
- Full files count (complete file content)
- Snippet files count (partial content)
- Truncated files count
- Context characters
- Detection characters
- Configuration: maxFiles, contextLines, maxBytes
- Success/failure outcome
- Duration in milliseconds
- Error message (if failed)

### `top`
Shows the top commands, modes, sources, and strategies ranked by total operations.

## Features

### Context Building Strategies

The system automatically infers the strategy based on input paths:

| Strategy | Description |
|----------|-------------|
| `none` | No paths provided |
| `files` | Only individual files provided |
| `directories` | Only directories provided (expanded to files) |
| `mixed` | Combination of files and directories |

### File Collection

When directories are provided, files are collected with:

1. **Skip Directories**: Automatically skips common directories:
   - `.git`, `node_modules`, `dist`, `build`, `out`, `coverage`
   - `.next`, `.venv`, `.tox`, `__pycache__`

2. **Code Extensions**: Only includes files with code-related extensions:
   - JavaScript/TypeScript: `.js`, `.jsx`, `.ts`, `.tsx`
   - Python: `.py`
   - Ruby: `.rb`
   - PHP: `.php`
   - Go: `.go`
   - Rust: `.rs`
   - Java/Kotlin: `.java`, `.kt`
   - Swift: `.swift`
   - Dart: `.dart`
   - C/C++/C#: `.c`, `.h`, `.cpp`, `.hpp`, `.cs`
   - Config: `.json`, `.yml`, `.yaml`

3. **Max Files Limit**: Respects `maxFiles` option (default: 4)

### File Content Modes

Each file is processed in one of two modes:

#### Full Mode
- Used when file size <= `maxBytes` (default: 200,000 bytes)
- Or when `fullFile` option is explicitly set
- Returns complete file content with line numbers

#### Snippet Mode
- Used when file size > `maxBytes`
- Or when `snippet` option is explicitly set
- Returns first N lines (default: 80 context lines, max 160 total)
- Stream-based reading for efficiency

### Context Output Format

Files are formatted with line numbers:
```
Context roots: /path/to/root1, /path/to/root2
Files included: 3

FILE: /path/to/file1.ts
RANGE: lines 1-120
CONTENT:
1 | import { foo } from 'bar';
2 | 
3 | export function main() {
...

FILE: /path/to/missing.ts
STATUS: missing (file not found)
```

### Comprehensive Filtering

Filter by any combination of:
- **Command**: Specific command name
- **Mode**: Operation mode (analyze/fix/maintenance)
- **Source**: Source identifier
- **Strategy**: Context building strategy
- **Success**: Success or failure outcome

### History Management

- Stores up to 1,000 context operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Context Building Health
```bash
# Get overall context statistics
errpilot context-observability --section summary
```

### Analyze Strategy Performance
```bash
# View success rates by strategy
errpilot context-observability --section strategies
```

### Debug Missing Files
```bash
# View operations with missing files
errpilot context-observability --section recent --recent 50
```

### Track Directory-Based Context
```bash
# Filter to directory strategy operations
errpilot context-observability --strategy directories --section summary
```

### Debug Failed Operations
```bash
# View only failed context builds
errpilot context-observability --success false --section recent
```

### Export for Analysis
```bash
# Export full context observability as JSON
errpilot context-observability --json > context-metrics.json
```

## Recorded Metrics

Each context operation records:

| Metric | Description |
|--------|-------------|
| `command` | Command that built context |
| `mode` | Operation mode: analyze, fix, maintenance |
| `source` | Source identifier |
| `strategy` | Strategy: none, files, directories, mixed |
| `pathCount` | Number of input paths provided |
| `roots` | Number of directory roots expanded |
| `filesIncluded` | Number of files successfully included |
| `missing` | Number of missing files/directories |
| `totalBytes` | Total bytes collected |
| `avgBytesPerFile` | Average bytes per file |
| `fullFiles` | Files included in full mode |
| `snippetFiles` | Files included in snippet mode |
| `truncatedFiles` | Files truncated due to size |
| `contextChars` | Total characters in context output |
| `detectionChars` | Characters in detection text |
| `maxFiles` | Maximum files configured |
| `contextLines` | Context lines configured |
| `maxBytes` | Maximum bytes per file configured |
| `success` | Operation success (boolean) |
| `durationMs` | Operation duration in milliseconds |
| `error` | Error message (if failed) |

## Context Building API

### `buildContextFromPaths(options)`

Build context from a list of paths:

```javascript
const context = await buildContextFromPaths({
  paths: ['./src', './tests/test.ts', './config'],
  baseDir: '/path/to/project',
  options: {
    contextMaxFiles: 4,
    contextLines: 80,
    contextMaxBytes: 200000,
    fullFile: false,
    snippet: false,
    command: 'analyze',
    mode: 'analyze',
    source: 'cli-node',
    record: true,
  },
});
```

Returns:
- **contextText**: Formatted context with line numbers
- **detectionText**: Concatenated file contents for detection
- **files**: Array of file paths included

## Configuration Options

| Option | Description | Default |
|--------|-------------|---------|
| `contextMaxFiles` | Maximum files to include | 4 |
| `contextLines` | Lines per snippet | 80 |
| `contextMaxBytes` | Max bytes per file | 200,000 |
| `fullFile` | Force full file content | false |
| `snippet` | Force snippet mode | false |

## Storage

Context observability data is stored in:
- **Default**: `~/.errpilot/context-history.json`
- **Override**: Set `ERRPILOT_CONTEXT_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_CONTEXT_HISTORY_FILE` | Custom path for context history file |

## Related Commands

- [`errpilot analyze`](analyze.md) - Analyze errors with optional context inputs
- [`errpilot run`](run.md) - Run commands and attach context to failure analysis
- [`errpilot fix`](fix.md) - Build fix context for patch generation
