# `errpilot summary`

Inspect and manage batch summary observability history.

## Synopsis

```bash
errpilot summary
errpilot summary --section summary
errpilot summary --section recent --recent 25
errpilot summary --provider openai --model gpt-4.1-mini
errpilot summary --clear
errpilot summary --json
```

## Description

The `summary` command provides comprehensive visibility into batch summary analytics. It tracks analysis results across multiple dimensions including languages, error types, files, providers, and models, with confidence score aggregation and CI integration tracking.

## Key Options

- `--section <all|summary|commands|modes|providers|models|recent|top>` - Specify which observability section to display
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all summary observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate batch summary statistics including:
- **totalRuns**: Total number of summary operations
- **totalItems**: Total items analyzed across all runs
- **avgItemsPerRun**: Average items per summary run
- **avgConfidenceScore**: Average confidence score across all analyses
- **ciRuns**: Number of runs executed in CI environment
- **ciRate**: Ratio of CI runs to total runs
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **providers**: Number of unique providers tracked
- **models**: Number of unique models tracked
- **lastSeen**: Timestamp of most recent summary operation

### `commands`
Breakdown by command that generated summaries, showing:
- Total runs per command
- Total items analyzed
- Average items per run
- Average confidence score

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`), with the same metrics as commands.

### `providers`
Breakdown by LLM provider (e.g., `openai`, `anthropic`, `ollama`), showing:
- Total runs per provider
- Total items analyzed
- Average items per run
- Average confidence score

### `models`
Breakdown by model name with the same metrics as providers.

### `recent`
Lists the most recent summary operations with full details:
- Timestamp
- Command and mode
- Provider and model
- Total items analyzed
- Number of languages detected
- Number of error types found
- Number of files involved
- Average confidence score
- CI execution flag
- Top error type detected
- Top language detected
- Top file involved
- Source identifier

### `top`
Shows the top commands, modes, providers, and models ranked by total runs.

## Features

### Analysis Summarization

The `summarizeAnalyses` function aggregates analysis results from multiple items:

```javascript
const summary = summarizeAnalyses(items, {
  command: 'batch',
  mode: 'analyze',
  provider: 'openai',
  model: 'gpt-4.1-mini',
  ci: true,
  record: true,
  source: 'cli-node',
});
```

### Multi-Dimensional Breakdowns

Tracks analysis results across multiple dimensions:

1. **By Language**: Distribution of errors by programming language
2. **By Error Type**: Distribution by error type/category
3. **By File**: Distribution by source file
4. **By Provider**: Distribution by LLM provider
5. **By Model**: Distribution by model name

### Confidence Score Aggregation

Comprehensive confidence tracking:
- **Average Confidence Score**: Mean confidence across all analyses
- **Confidence Samples**: Count of analyses with confidence scores
- **Per-Dimension Averages**: Average confidence by provider, model, etc.

### Top Items Ranking

Automatically identifies top items in each dimension:
- **Top Languages**: Most frequently analyzed languages
- **Top Error Types**: Most common error types
- **Top Files**: Files with most errors
- **Top Providers**: Most-used providers
- **Top Models**: Most-used models

### CI Integration Tracking

Tracks CI vs. non-CI executions:
- **CI Runs**: Count of CI-triggered analyses
- **CI Rate**: Ratio of CI runs to total
- Separate filtering for CI vs. manual runs

### Comprehensive Filtering

Filter by any combination of:
- **Command**: Specific command name
- **Mode**: Operation mode (analyze/fix)
- **Provider**: LLM provider
- **Model**: Model name

### History Management

- Stores up to 800 summary events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Analysis Performance
```bash
# Get overall summary statistics
errpilot summary --section summary
```

### Analyze Provider Performance
```bash
# View analysis stats by provider
errpilot summary --section providers
```

### Track CI Analysis Trends
```bash
# View recent CI-triggered analyses
errpilot summary --section recent --recent 50
```

### Debug Model-Specific Behavior
```bash
# Filter to specific provider and model
errpilot summary --provider openai --model gpt-4.1-mini
```

### Compare Command Performance
```bash
# See which commands generate most analyses
errpilot summary --section commands
```

### Export for Analysis
```bash
# Export full summary data as JSON
errpilot summary --json > summary-metrics.json
```

## Recorded Metrics

Each summary operation records:

| Metric | Description |
|--------|-------------|
| `command` | Command that generated the summary |
| `mode` | Operation mode: analyze, fix |
| `provider` | LLM provider name |
| `model` | Model name |
| `total` | Total items analyzed |
| `languages` | Number of unique languages detected |
| `errorTypes` | Number of unique error types found |
| `files` | Number of unique files involved |
| `avgConfidenceScore` | Average confidence score |
| `ci` | Whether executed in CI environment |
| `topErrorType` | Most common error type |
| `topLanguage` | Most common language |
| `topFile` | File with most errors |
| `source` | Source identifier |

## Analysis Summary Structure

The `summarizeAnalyses` function returns:

```javascript
{
  total: 42,                          // Total items analyzed
  byLanguage: {                       // Count by language
    python: 20,
    typescript: 15,
    go: 7
  },
  byErrorType: {                      // Count by error type
    TypeError: 18,
    SyntaxError: 12,
    ReferenceError: 12
  },
  byFile: {                           // Count by file
    src/index.ts: 10,
    tests/test_main.py: 8
  },
  byProvider: {                       // Count by provider
    openai: 30,
    anthropic: 12
  },
  byModel: {                          // Count by model
    'gpt-4.1-mini': 25,
    'claude-3-5-sonnet': 17
  },
  topLanguages: [                     // Top 5 languages
    { key: 'python', count: 20 },
    { key: 'typescript', count: 15 }
  ],
  topErrorTypes: [                    // Top 5 error types
    { key: 'TypeError', count: 18 },
    { key: 'SyntaxError', count: 12 }
  ],
  topFiles: [                         // Top 5 files
    { key: 'src/index.ts', count: 10 }
  ],
  topProviders: [                     // Top 5 providers
    { key: 'openai', count: 30 }
  ],
  topModels: [                        // Top 5 models
    { key: 'gpt-4.1-mini', count: 25 }
  ],
  avgConfidenceScore: 0.78,           // Average confidence
  confidenceSamples: 42               // Samples with scores
}
```

## Storage

Summary observability data is stored in:
- **Default**: `~/.config/errpilot-summary` (Conf store)
- **Fallback**: In-memory Map if Conf store unavailable

## Related Commands

- `errpilot batch` - Execute batch analysis
- `errpilot batch-observability` - View batch extraction metrics
