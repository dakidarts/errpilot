# `errpilot batch-observability`

Inspect and manage batch extraction observability history.

## Synopsis

```bash
errpilot batch-observability
errpilot batch-observability --section summary
errpilot batch-observability --section recent --recent 25
errpilot batch-observability --clear
errpilot batch-observability --json
```

## Description

The `batch-observability` command provides comprehensive visibility into batch log ingestion operations. It tracks error block extraction statistics, pattern matching performance, and processing efficiency across all batch operations.

## Key Options

- `--section <all|summary|commands|modes|sources|recent|top>` - Specify which observability section to display
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--clear` - Clear all batch observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns, and recent history.

### `summary`
Shows aggregate statistics including:
- **totalRuns**: Total number of batch operations
- **totalInputs**: Total number of inputs processed
- **totalLines**: Total lines across all inputs
- **totalBlocks**: Total error blocks extracted
- **startMatches**: Pattern matches for error start detection
- **tracebackStarts**: Python traceback pattern matches
- **truncatedBlocks**: Blocks truncated due to size limits
- **fallbackInputs**: Inputs that used fallback extraction
- **avgInputsPerRun**: Average inputs per batch run
- **avgBlocksPerRun**: Average blocks extracted per run
- **avgLinesPerBlock**: Average lines per extracted block
- **truncationRate**: Percentage of blocks that were truncated
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **sources**: Number of unique sources tracked
- **lastSeen**: Timestamp of most recent batch operation

### `commands`
Breakdown of batch operations by command, showing:
- Total runs per command
- Total inputs, blocks, and lines processed
- Average blocks per run
- Average lines per block
- Truncation rate

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`), showing the same metrics as the commands breakdown.

### `sources`
Breakdown by source identifier, useful for tracking batch operations across different integrations or entry points.

### `recent`
Lists the most recent batch operations with full details including:
- Timestamp
- Command and mode
- Source identifier
- Input/block/line counts
- Pattern match statistics
- Truncation and fallback metrics

### `top`
Shows the top commands, modes, and sources ranked by total runs.

## Features

### Error Block Extraction Tracking

The batch observability system tracks detailed statistics about error block extraction:

1. **Pattern Matching**: Monitors how many error blocks were detected using start patterns vs. Python traceback patterns
2. **Truncation Monitoring**: Tracks blocks that exceeded the maximum lines per block limit
3. **Fallback Detection**: Records when the fallback extraction method was used (no patterns matched)

### Performance Metrics

- **Extraction Efficiency**: Average blocks and lines processed per run
- **Pattern Effectiveness**: Ratio of pattern matches to total blocks
- **Size Management**: Truncation rates and average block sizes

### Filtering Capabilities

Filter observability data by:
- **Command**: View batch operations for specific commands
- **Mode**: Analyze behavior in different modes (analyze vs. fix)
- **Source**: Track operations from different sources or integrations

### History Management

- Stores up to 1,000 batch operation events
- Supports JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Batch Processing Health
```bash
# Get overall batch processing statistics
errpilot batch-observability --section summary
```

### Analyze Extraction Efficiency
```bash
# View recent batch operations with extraction details
errpilot batch-observability --section recent --recent 50
```

### Compare Command Performance
```bash
# See breakdown by command
errpilot batch-observability --section commands
```

### Debug Pattern Matching Issues
```bash
# Filter by specific command to investigate extraction behavior
errpilot batch-observability --command batch --section recent
```

### Export for Analysis
```bash
# Export full observability data as JSON
errpilot batch-observability --json > batch-metrics.json
```

## Recorded Metrics

Each batch operation records:

| Metric | Description |
|--------|-------------|
| `totalInputs` | Number of inputs in the batch |
| `totalLines` | Total lines across all inputs |
| `totalBlocks` | Number of error blocks extracted |
| `startMatches` | Pattern matches for error detection |
| `tracebackStarts` | Python traceback pattern matches |
| `truncatedBlocks` | Blocks exceeding size limits |
| `fallbackInputs` | Inputs using fallback extraction |
| `avgLinesPerBlock` | Average lines per extracted block |
| `maxBlocks` | Maximum blocks configured |
| `maxLinesPerBlock` | Maximum lines per block configured |
| `topErrorType` | Most common error type detected |

## Storage

Batch observability data is stored in:
- **Default**: `~/.config/errpilot-batch` (Conf store)
- **Fallback**: In-memory Map if Conf store unavailable

## Related Commands

- `errpilot batch` - Execute batch log ingestion
- `errpilot summary` - View batch summary analytics
