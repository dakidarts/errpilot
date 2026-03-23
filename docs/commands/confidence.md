# `errpilot confidence`

Inspect and manage confidence calibration history.

## Synopsis

```bash
errpilot confidence
errpilot confidence --section summary
errpilot confidence --section recent --recent 25
errpilot confidence --provider openai --model gpt-4.1-mini
errpilot confidence --clear
errpilot confidence --json
```

## Description

The `confidence` command provides comprehensive visibility into confidence calibration and fix outcome tracking. It records the success/failure of fix operations and uses this historical data to calibrate confidence scores, improving the reliability of confidence assessments over time.

## Key Options

- `--section <all|summary|providers|models|languages|commands|recent|top>` - Specify which observability section to display
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--language <name>` - Filter by programming language
- `--command <name>` - Filter by command name
- `--success <true|false>` - Filter by success outcome
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all confidence calibration history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate confidence statistics including:
- **total**: Total fix outcomes recorded
- **success**: Number of successful fixes
- **failure**: Number of failed fixes
- **successRate**: Overall success rate (0.0 - 1.0)
- **providers**: Number of unique providers tracked
- **models**: Number of unique models tracked
- **languages**: Number of unique languages tracked
- **commands**: Number of unique commands tracked

### `providers`
Breakdown by LLM provider (e.g., `openai`, `anthropic`, `ollama`), showing:
- Total fix outcomes per provider
- Success and failure counts
- Success rate percentage

### `models`
Breakdown by model name (e.g., `gpt-4.1-mini`, `claude-3-5-sonnet`), with the same metrics as providers.

### `languages`
Breakdown by programming language (e.g., `python`, `javascript`, `typescript`), showing fix success rates per language.

### `commands`
Breakdown by command that recorded fix outcomes, useful for tracking which commands have higher success rates.

### `recent`
Lists the most recent fix outcomes with full details:
- Timestamp
- Programming language
- Provider and model used
- Command that recorded the outcome
- Success/failure result
- Confidence score and level (if recorded)
- Source identifier

### `top`
Shows the top providers, models, languages, and commands ranked by total outcomes.

## Features

### Confidence Calibration

The confidence system uses historical fix outcomes to calibrate confidence scores:

1. **Base Confidence**: Initial confidence score from the model's response analysis
2. **Historical Adjustment**: Adjustment based on recent success rates
3. **Calibrated Score**: Final score = base score + adjustment (clamped to 0.05 - 0.95)

### Success Rate Tracking

- **Current Window**: Success rate over the last N days (default: 30 days)
- **Previous Window**: Success rate from the prior period for comparison
- **Delta**: Change in success rate between windows
- **Sample Size Requirements**: Minimum 3 samples for calibration adjustments

### Confidence Levels

Calibrated scores are mapped to levels:
- **high**: Score >= 0.70
- **medium**: Score >= 0.45 and < 0.70
- **low**: Score < 0.45

### Adjustment Calculation

The calibration adjustment is calculated as:
```
adjustment = (successRate - 0.5) * 0.28
```

This means:
- 100% success rate → +0.14 adjustment
- 50% success rate → 0 adjustment (baseline)
- 0% success rate → -0.14 adjustment

### Comprehensive Filtering

Filter by any combination of:
- **Language**: Specific programming language
- **Provider**: Specific LLM provider
- **Model**: Specific model name
- **Command**: Specific command
- **Success**: Filter to only successes or failures

### History Management

- Stores up to 800 fix outcome events
- Time-windowed analysis (default: 30 days)
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Overall Calibration Quality
```bash
# Get overall confidence statistics
errpilot confidence --section summary
```

### Analyze Provider Performance
```bash
# View success rates by provider
errpilot confidence --section providers
```

### Debug Model-Specific Issues
```bash
# Filter to specific provider and model
errpilot confidence --provider openai --model gpt-4.1-mini
```

### Track Language-Specific Performance
```bash
# See how fixes perform for Python
errpilot confidence --language python
```

### Review Recent Outcomes
```bash
# View recent fix outcomes
errpilot confidence --section recent --recent 50
```

### Export for Analysis
```bash
# Export full confidence data as JSON
errpilot confidence --json > confidence-metrics.json
```

## Recorded Metrics

Each fix outcome records:

| Metric | Description |
|--------|-------------|
| `language` | Programming language of the fix |
| `provider` | LLM provider used |
| `model` | Model name used |
| `command` | Command that recorded the outcome |
| `success` | Whether the fix was successful (boolean) |
| `score` | Confidence score (0.0 - 1.0) |
| `level` | Confidence level: high, medium, low |
| `source` | Source identifier |

## Calibration API

### `getCalibration(options)`

Retrieves calibration data for a specific context:

```javascript
const calibration = getCalibration({
  language: 'python',
  provider: 'openai',
  model: 'gpt-4.1-mini',
  command: 'fix',
  windowDays: 30,
});
```

Returns:
- **sampleSize**: Total samples in the analysis window
- **successRate**: Success rate (0.0 - 1.0)
- **adjustment**: Calibration adjustment to apply
- **currentWindowDays**: Days in the current window
- **currentSampleSize**: Samples in current window
- **currentSuccessRate**: Current window success rate
- **lastSampleSize**: Samples in previous window
- **lastSuccessRate**: Previous window success rate
- **deltaSuccessRate**: Change in success rate

### `calibrateConfidence(baseConfidence, meta)`

Applies calibration to a base confidence score:

```javascript
const calibrated = calibrateConfidence(
  { score: 0.75, level: 'high' },
  { language: 'python', provider: 'openai', model: 'gpt-4.1-mini' }
);
```

Returns calibrated confidence with:
- **score**: Adjusted confidence score
- **level**: Adjusted confidence level
- **calibration**: Full calibration data including reason

## Storage

Confidence calibration data is stored in:
- **Default**: `~/.errpilot/confidence-history.json`
- **Override**: Set `ERRPILOT_CONFIDENCE_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_CONFIDENCE_HISTORY_FILE` | Custom path for confidence history file |

## Related Commands

- `errpilot fix` - Apply fixes (records outcomes)
- `errpilot batch` - Batch operations that use confidence scoring
