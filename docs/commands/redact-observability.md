# `errpilot redact-observability`

Inspect and manage redaction observability history.

## Synopsis

```bash
errpilot redact-observability
errpilot redact-observability --section summary
errpilot redact-observability --section rules
errpilot redact-observability --changed true
errpilot redact-observability --rule openai_key
errpilot redact-observability --clear
errpilot redact-observability --json
```

## Description

The `redact-observability` command provides comprehensive visibility into secret redaction operations. It tracks whether redaction was enabled, which rules fired, redaction volume, and success rates across all commands that process potentially sensitive data.

## Key Options

- `--section <all|summary|commands|modes|sources|rules|recent|top>` - Specify which observability section to display
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--redact-enabled <true|false>` - Filter by redaction enabled state
- `--redact-emails <true|false>` - Filter by email redaction state
- `--changed <true|false>` - Filter by whether output was modified
- `--success <true|false>` - Filter by success outcome
- `--rule <name>` - Filter by specific redaction rule
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all redaction observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, rule statistics, and recent history.

### `summary`
Shows aggregate redaction statistics including:
- **total**: Total redaction operations recorded
- **success**: Number of successful operations
- **failed**: Number of failed operations
- **successRate**: Overall success rate (0.0 - 1.0)
- **enabled**: Operations with redaction enabled
- **disabled**: Operations with redaction disabled
- **enabledRate**: Ratio of enabled operations
- **emailsEnabled**: Operations with email redaction enabled
- **emailRate**: Ratio of email redaction enabled
- **changed**: Operations that modified output
- **unchanged**: Operations with no modifications
- **changedRate**: Ratio of operations that changed output
- **totalRedactions**: Total redactions performed
- **avgRedactionsPerRun**: Average redactions per operation
- **avgInputChars**: Average input characters processed
- **avgOutputChars**: Average output characters after redaction
- **avgDurationMs**: Average operation duration in milliseconds
- **commands**: Number of unique commands tracked
- **modes**: Number of unique modes tracked
- **sources**: Number of unique sources tracked
- **rules**: Number of unique rules that fired
- **lastSeen**: Timestamp of most recent operation

### `commands`
Breakdown by command that performed redaction, showing:
- Total operations per command
- Success and failure counts
- Success rate
- Enabled/disabled counts and rate
- Changed/unchanged counts and rate
- Total redactions performed
- Average redactions per run
- Average input/output characters
- Average duration in milliseconds

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`), with the same metrics as commands.

### `sources`
Breakdown by source identifier (e.g., `cli-node`, `cli-python`, `vscode-extension`).

### `rules`
Breakdown by redaction rule, showing:
- **total**: Total matches for this rule
- **runs**: Number of runs where rule fired
- **avgPerRun**: Average matches per run where rule fired

### `recent`
Lists the most recent redaction operations with full details:
- Timestamp
- Command and mode
- Source identifier
- Redaction enabled flag
- Email redaction enabled flag
- Changed flag (whether output was modified)
- Input characters
- Output characters
- Redacted count
- Rule hits (per-rule match counts)
- Success/failure outcome
- Duration in milliseconds
- Error message (if failed)

### `top`
Shows the top commands, sources, and rules ranked by total operations or redactions.

## Features

### Default Redaction Rules

The system includes comprehensive default patterns for detecting secrets:

| Rule Label | Pattern Description | Example Match |
|------------|---------------------|---------------|
| `openai_key` | OpenAI API keys | `sk-proj-abcdefghijklmnopqrst` |
| `github_token` | GitHub tokens (all types) | `ghp_abcdefghijklmnopqrstuvwxyz` |
| `slack_token` | Slack tokens | `xoxb-123456789-abcdefghij` |
| `google_api_key` | Google API keys | `AIzaabcdefghijklmnopqrstuvwxyz12345` |
| `stripe_key` | Stripe API keys | `sk_live_abcdefghijklmnop` |
| `aws_access_key` | AWS access key IDs | `AKIAIOSFODNN7EXAMPLE` |
| `aws_secret_key` | AWS secret access keys | `aws_secret_access_key=wJalrXUtnFEMI...` |
| `private_key` | PEM private keys | `-----BEGIN RSA PRIVATE KEY-----...` |
| `jwt` | JSON Web Tokens | `eyJhbGciOiJIUzI1NiIsInR5cCI6...` |
| `bearer_token` | Bearer authorization tokens | `Bearer abcdefghijklmnopqrstuvwxyz` |
| `password_kv` | Password key-value pairs | `password=secret123` |
| `api_key_kv` | API key key-value pairs | `api_key=abcdefghijklmnop` |

### Email Redaction

Optional email redaction (disabled by default):
- Pattern: Standard email format
- Label: `email`
- Must be explicitly enabled via `redactEmails: true`

### Redaction Format

Matched secrets are replaced with:
```
[REDACTED:<rule_label>]
```

For example:
- `sk-proj-abc123...` → `[REDACTED:openai_key]`
- `user@example.com` → `[REDACTED:email]`

### Rule Hit Tracking

Each redaction operation tracks:
- Which rules fired
- How many matches per rule
- Total redactions across all rules

### Comprehensive Filtering

Filter by any combination of:
- **Command**: Specific command name
- **Mode**: Operation mode
- **Source**: Source identifier
- **Redact Enabled**: Whether redaction was enabled
- **Redact Emails**: Whether email redaction was enabled
- **Changed**: Whether output was modified
- **Success**: Success or failure outcome
- **Rule**: Specific rule that fired

### History Management

- Stores up to 1,000 redaction operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Redaction Health
```bash
# Get overall redaction statistics
errpilot redact-observability --section summary
```

### Identify Most Common Secrets
```bash
# View top redaction rules by hits
errpilot redact-observability --section rules --top 10
```

### Debug Changed Outputs
```bash
# View only operations that modified output
errpilot redact-observability --changed true --section recent
```

### Track Email Redaction
```bash
# Filter to operations with email redaction enabled
errpilot redact-observability --redact-emails true --section summary
```

### Analyze Specific Rule Usage
```bash
# View operations that matched a specific rule
errpilot redact-observability --rule openai_key --section recent
```

### Compare Command Redaction Behavior
```bash
# See redaction stats by command
errpilot redact-observability --section commands
```

### Export for Analysis
```bash
# Export full redaction data as JSON
errpilot redact-observability --json > redaction-metrics.json
```

## Recorded Metrics

Each redaction operation records:

| Metric | Description |
|--------|-------------|
| `command` | Command that performed redaction |
| `mode` | Operation mode |
| `source` | Source identifier |
| `redactEnabled` | Whether redaction was enabled (boolean) |
| `redactEmails` | Whether email redaction was enabled (boolean) |
| `changed` | Whether output was modified (boolean) |
| `inputChars` | Input text length in characters |
| `outputChars` | Output text length in characters |
| `redactedCount` | Total number of redactions performed |
| `ruleHits` | Object with rule name → match count |
| `success` | Operation success (boolean) |
| `durationMs` | Operation duration in milliseconds |
| `error` | Error message (if failed) |

## Redaction API

### `redactText(text, options)`

Redact sensitive information from text:

```javascript
const result = redactText(errorLog, {
  redactEnabled: true,
  redactEmails: true,
  record: true,
  command: 'analyze',
  mode: 'analyze',
  source: 'cli-node',
});
```

Returns:
- **redacted**: Text with secrets replaced
- **redactedCount**: Total number of redactions
- **ruleHits**: Object mapping rule names to match counts
- **changed**: Boolean indicating if text was modified

Example output:
```javascript
{
  redacted: 'Error with key [REDACTED:openai_key] and email [REDACTED:email]',
  redactedCount: 2,
  ruleHits: {
    openai_key: 1,
    email: 1
  },
  changed: true
}
```

### Rule Hit Structure

The `ruleHits` object tracks matches per rule:
```javascript
{
  openai_key: 3,
  github_token: 1,
  password_kv: 2,
  email: 5
}
```

## Configuration

### Default Behavior

- **Redaction**: Enabled by default in analyze/fix flows
- **Email Redaction**: Disabled by default (must be explicitly enabled)
- **Recording**: Enabled when `record: true` option passed

### Custom Patterns

The system uses predefined patterns. To add custom patterns, extend the `DEFAULT_PATTERNS` array:

```javascript
const CUSTOM_PATTERNS = [
  {
    label: 'custom_secret',
    pattern: /CUSTOM_[A-Z0-9]{20,}/g
  }
];
```

## Storage

Redaction observability data is stored in:
- **Default**: `~/.errpilot/redact-history.json`
- **Override**: Set `ERRPILOT_REDACT_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_REDACT_HISTORY_FILE` | Custom path for redaction history file |

## Related Commands

- [`errpilot analyze`](analyze.md) - Analyze errors with redaction
- [`errpilot run`](run.md) - Execute commands with redaction
- [`errpilot fix`](fix.md) - Apply fixes with redaction
