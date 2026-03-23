# `errpilot rollback-observability`

Inspect and manage rollback extraction/snapshot/restore observability history.

## Synopsis

```bash
errpilot rollback-observability
errpilot rollback-observability --section summary
errpilot rollback-observability --section recent --recent 25
errpilot rollback-observability --op restore --source vscode
errpilot rollback-observability --success false
errpilot rollback-observability --clear
errpilot rollback-observability --json
```

## Description

The `rollback-observability` command provides comprehensive visibility into rollback lifecycle operations. It tracks the complete rollback workflow from diff path extraction through snapshot capture to state restoration, ensuring safe fix application and recovery capabilities across all runtime surfaces.

## Key Options

- `--section <all|summary|operations|commands|modes|sources|recent|top>` - Specify which observability section to display
- `--op <extract|capture|restore>` - Filter by operation type
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--success <true|false>` - Filter by success outcome
- `--unstage <true|false>` - Filter by unstage flag (git reset)
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all rollback observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate rollback statistics including:
- **total**: Total rollback operations recorded
- **success**: Number of successful operations
- **failed**: Number of failed operations
- **successRate**: Overall success rate (0.0 - 1.0)
- **totalTouched**: Total files touched across all operations
- **totalBytesCaptured**: Total bytes captured in snapshots
- **totalBytesRestored**: Total bytes restored from snapshots
- **totalRemoved**: Total files removed during restore
- **totalRestored**: Total files restored during restore
- **avgTouched**: Average files touched per operation
- **avgDurationMs**: Average operation duration in milliseconds
- **operations**: Number of unique operation types
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **sources**: Number of unique runtime sources
- **lastSeen**: Timestamp of most recent operation

### `operations`
Breakdown by operation type:

#### `extract`
Diff path extraction - parses unified diff output to identify touched files:
- Total extractions
- Success rate
- Average files extracted
- Average duration

#### `capture`
Pre-apply snapshot capture - backs up original file contents:
- Total captures
- Success rate
- Average files captured
- Average bytes captured
- Average duration

#### `restore`
State restoration - restores original files from snapshot:
- Total restores
- Success rate
- Average files restored/removed
- Average bytes restored
- Unstage operations count
- Average duration

### `commands`
Breakdown by command that triggered rollback operations, showing:
- Total operations per command
- Success and failure counts
- Success rate
- Average files touched
- Average duration in milliseconds
- Total bytes captured/restored

### `modes`
Breakdown by operation mode (e.g., `fix`, `heal`), with the same metrics as commands.

### `sources`
Breakdown by runtime source:
- **cli-node**: Node.js CLI
- **cli-python**: Python CLI
- **vscode**: VS Code extension
- Other custom sources

### `recent`
Lists the most recent rollback operations with full details:
- Timestamp
- Operation type (extract/capture/restore)
- Command and mode
- Source identifier
- Success/failure outcome
- Touched files count
- Existed files count (for capture)
- Restored files count (for restore)
- Removed files count (for restore)
- Bytes captured (for capture)
- Bytes restored (for restore)
- Unstage flag (for restore with git reset)
- Duration in milliseconds
- Error message (if failed)

### `top`
Shows the top operations, commands, and sources ranked by total operations.

## Features

### Rollback Lifecycle

The rollback system operates in three phases:

#### Phase 1: Extract
Parses unified diff output to identify modified files:
```diff
+++ b/src/index.ts
+++ b/tests/test.ts
```
- Extracts file paths from `+++` lines
- Handles `/dev/null` (new files)
- Normalizes `b/` prefix
- Records touched file count

#### Phase 2: Capture
Creates snapshots of original file contents before applying changes:
- Reads current file contents
- Records file existence status
- Captures byte counts
- Returns snapshot array for later restoration

#### Phase 3: Restore
Restores original state from captured snapshot:
- Restores existed files with original content
- Removes files that didn't exist before
- Optionally runs `git reset -- <files>` to unstage
- Records restored/removed counts

### Git Integration

The restore operation supports git unstage:
- **unstage: true**: Runs `git reset -- <paths>` after restore
- **unstage: false**: Only restores file contents
- Captures git command output and errors

### File Operations

| Operation | Action |
|-----------|--------|
| **Capture existed** | Read file content into snapshot |
| **Capture new** | Record as non-existent |
| **Restore existed** | Write original content back |
| **Restore new** | Delete the new file |

### Comprehensive Filtering

Filter by any combination of:
- **Operation**: extract, capture, or restore
- **Command**: Specific command name
- **Mode**: Operation mode
- **Source**: Runtime source
- **Success**: Success or failure outcome
- **Unstage**: Whether git unstage was performed

### History Management

- Stores up to 1,200 rollback operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Rollback Health
```bash
# Get overall rollback statistics
errpilot rollback-observability --section summary
```

### Analyze Operation Performance
```bash
# View breakdown by operation type
errpilot rollback-observability --section operations
```

### Debug VS Code Rollback Behavior
```bash
# Filter to VS Code extension only
errpilot rollback-observability --source vscode --section recent
```

### Track Failed Restores
```bash
# View failed restore operations
errpilot rollback-observability --op restore --success false --section recent
```

### Monitor Capture Efficiency
```bash
# View capture operation metrics
errpilot rollback-observability --op capture --section summary
```

### Track Git Unstage Operations
```bash
# View operations with git unstage
errpilot rollback-observability --unstage true --section recent
```

### Export for Analysis
```bash
# Export full rollback data as JSON
errpilot rollback-observability --json > rollback-metrics.json
```

## Recorded Metrics

Each rollback operation records:

| Metric | Description |
|--------|-------------|
| `op` | Operation type: extract, capture, restore |
| `command` | Command that triggered rollback |
| `mode` | Operation mode |
| `source` | Source identifier |
| `success` | Operation success (boolean) |
| `touched` | Number of files touched |
| `existed` | Number of files that existed (capture only) |
| `restored` | Number of files restored (restore only) |
| `removed` | Number of files removed (restore only) |
| `bytesCaptured` | Bytes captured (capture only) |
| `bytesRestored` | Bytes restored (restore only) |
| `unstage` | Git unstage performed (restore only) |
| `durationMs` | Operation duration in milliseconds |
| `error` | Error message (if failed) |

## Rollback API

### `getTouchedDiffPaths(diffBody, options)`

Extract file paths from unified diff:

```javascript
const paths = getTouchedDiffPaths(diffOutput, {
  command: 'fix',
  mode: 'fix',
  source: 'cli-node',
  record: true,
});
// Returns: ['src/index.ts', 'tests/test.ts']
```

### `captureRollbackSnapshot(diffBodyOrPaths, baseDir, options)`

Capture snapshot of files before applying changes:

```javascript
const snapshot = captureRollbackSnapshot(diffOutput, '/path/to/project', {
  command: 'fix',
  mode: 'fix',
  source: 'cli-node',
  record: true,
});
// Returns: [{ relPath, absPath, existed, content }, ...]
```

### `restoreRollbackSnapshot(snapshot, options)`

Restore files from captured snapshot:

```javascript
restoreRollbackSnapshot(snapshot, {
  unstage: true,  // Also run git reset
  command: 'fix',
  mode: 'fix',
  source: 'cli-node',
  record: true,
});
```

## Operation Workflows

### Extract Workflow
```
1. Parse diff output line by line
2. Find lines starting with "+++ "
3. Extract path (remove "+++ " prefix)
4. Skip "/dev/null" (new files)
5. Normalize "b/" prefix
6. Deduplicate paths
7. Record touched count
```

### Capture Workflow
```
1. Extract paths from diff (or use provided array)
2. For each path:
   - Check if file exists
   - If exists: read content, record bytes
   - If not: mark as non-existent
3. Return snapshot array
4. Record capture metrics
```

### Restore Workflow
```
1. For each snapshot entry:
   - If existed: write original content
   - If not existed: delete the file
2. If unstage: run git reset -- <paths>
3. Record restore metrics
```

## Storage

Rollback observability data is stored in:
- **Default**: `~/.errpilot/rollback-history.json`
- **Override**: Set `ERRPILOT_ROLLBACK_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_ROLLBACK_HISTORY_FILE` | Custom path for rollback history file |

## Related Commands

- [`errpilot fix`](fix.md) - Apply fixes with rollback on validation failure
- [`errpilot heal`](heal.md) - Iterative apply/validate loop with rollback
- [`errpilot patch preview`](patch.md) - Patch planning with rollback guidance
