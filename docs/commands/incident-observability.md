# `errpilot incident-observability`

Inspect and manage incident observability history across ingest/fix/timeline/share flows.

## Synopsis

```bash
errpilot incident-observability
errpilot incident-observability --section summary
errpilot incident-observability --section recent --recent 25
errpilot incident-observability --stage fix --source-type url
errpilot incident-observability --clear
errpilot incident-observability --json
```

## Description

The `incident-observability` command provides comprehensive visibility into incident processing workflows. It tracks all stages of incident handling from ingestion through fix generation, timeline creation, and sharing, with detailed metrics on success rates, latency, and confidence scores.

## Key Options

- `--section <all|summary|stages|source-types|providers|models|commands|sources|recent|top>` - Specify which observability section to display
- `--stage <ingest|fix|timeline|share|preview>` - Filter by incident processing stage
- `--source-type <url|file|raw|stdin>` - Filter by input source type
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--success <true|false>` - Filter by success outcome
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all incident observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate incident processing statistics including:
- **total**: Total incident operations recorded
- **success**: Number of successful operations
- **failed**: Number of failed operations
- **successRate**: Overall success rate (0.0 - 1.0)
- **ingests**: Operations at ingest stage
- **fixes**: Operations at fix stage
- **timelines**: Operations at timeline stage
- **shares**: Operations at share stage
- **previews**: Operations at preview stage
- **avgRawChars**: Average raw input characters
- **avgErrorChars**: Average extracted error characters
- **avgConfidenceScore**: Average confidence score
- **stages**: Number of unique stages tracked
- **sourceTypes**: Number of unique source types
- **providers**: Number of unique providers
- **models**: Number of unique models
- **commands**: Number of unique commands
- **sources**: Number of unique sources
- **lastSeen**: Timestamp of most recent operation

### `stages`
Breakdown by incident processing stage:
- **ingest**: Initial incident ingestion and parsing
- **fix**: Fix generation and analysis
- **timeline**: Timeline reconstruction
- **share**: Incident sharing/export
- **preview**: Preview generation

Each stage shows:
- Total operations
- Success and failure counts
- Success rate
- Average raw/error characters
- Average confidence score

### `source-types`
Breakdown by input source type:
- **url**: Incident data fetched from URL
- **file**: Incident data read from file
- **raw**: Raw text/JSON input
- **stdin**: Input from standard input

### `providers`
Breakdown by LLM provider (e.g., `openai`, `anthropic`, `ollama`), showing:
- Total operations per provider
- Success and failure counts
- Success rate
- Average character counts
- Average confidence score

### `models`
Breakdown by model name with the same metrics as providers.

### `commands`
Breakdown by command that processed incidents.

### `sources`
Breakdown by source identifier (e.g., `cli-node`, `cli-python`).

### `recent`
Lists the most recent incident operations with full details:
- Timestamp
- Stage and source type
- Command and mode
- Provider and model
- Severity level
- Payload format
- Character counts (raw and error)
- Incident ID (if available)
- URL host (if applicable)
- Success/failure outcome
- Confidence score
- Latency in milliseconds
- Error message (if failed)

### `top`
Shows the top stages, source types, providers, models, commands, and sources ranked by total operations.

## Features

### Incident Ingestion

The system tracks incident ingestion from multiple source types:

1. **URL Fetch**: Fetch incident data from HTTP endpoints
2. **File Read**: Load incident data from local files
3. **Raw Input**: Process raw text or JSON strings
4. **stdin**: Read from standard input

### Source Type Detection

Automatic source type inference:
- **stdin**: Detected when input is `-` or `stdinText` option provided
- **url**: Detected when input starts with `http://` or `https://`
- **file**: Detected when input path exists on filesystem
- **raw**: Default for all other inputs

### Severity Inference

Automatic severity classification from incident content:
- **critical**: sev0, sev1, critical, fatal, panic, outage, customer impact, p0
- **error**: sev2, error, exception, failed, 5xx, degraded, rollback
- **warning**: sev3, warn, warning, latency, timeout
- **info**: Default for all other content

### Incident ID Extraction

Extracts incident identifiers from multiple payload formats:
- `id`
- `event_id`
- `eventId`
- `issue.id`
- `incident.id`
- `fingerprint`

### Error Text Extraction

Intelligent error text extraction from various payload formats:
- **Sentry-style**: `exception.values` with type, value, and stack frames
- **Error objects**: `error` field with error details
- **Generic JSON**: Full payload as JSON
- **Plain text**: Raw text as-is

### Stage Tracking

Track incidents through the complete workflow:

| Stage | Description |
|-------|-------------|
| `ingest` | Initial incident loading and parsing |
| `fix` | Fix analysis and generation |
| `timeline` | Timeline reconstruction |
| `share` | Incident sharing/export |
| `preview` | Preview generation |

### Comprehensive Filtering

Filter by any combination of:
- **Stage**: Specific processing stage
- **Source Type**: Input source type
- **Provider**: LLM provider
- **Model**: Model name
- **Command**: Command name
- **Mode**: Operation mode
- **Source**: Source identifier
- **Success**: Success or failure outcome

### History Management

- Stores up to 1,000 incident operation events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Incident Processing Health
```bash
# Get overall incident processing statistics
errpilot incident-observability --section summary
```

### Analyze Stage Performance
```bash
# View success rates by stage
errpilot incident-observability --section stages
```

### Debug URL Fetch Issues
```bash
# Filter to URL-sourced incidents
errpilot incident-observability --source-type url
```

### Track Fix Stage Success
```bash
# View fix stage operations
errpilot incident-observability --stage fix --section recent
```

### Analyze Provider Performance
```bash
# See which providers handle incidents best
errpilot incident-observability --section providers
```

### Monitor Critical Incidents
```bash
# Filter to successful operations only
errpilot incident-observability --success true --section recent
```

### Export for Analysis
```bash
# Export full incident observability as JSON
errpilot incident-observability --json > incident-metrics.json
```

## Recorded Metrics

Each incident operation records:

| Metric | Description |
|--------|-------------|
| `stage` | Processing stage: ingest, fix, timeline, share, preview |
| `command` | Command that triggered the operation |
| `mode` | Operation mode: analyze, fix, maintenance |
| `source` | Source identifier |
| `sourceType` | Input source type: url, file, raw, stdin |
| `provider` | LLM provider name |
| `model` | Model name |
| `severity` | Inferred severity: critical, error, warning, info, unknown |
| `payloadFormat` | Format: json or text |
| `rawChars` | Total characters in raw input |
| `errorChars` | Characters in extracted error text |
| `errorLines` | Lines in extracted error text |
| `incidentId` | Extracted incident identifier |
| `urlHost` | Host from URL (if applicable) |
| `hasPayload` | Whether payload was present |
| `hasErrorText` | Whether error text was extracted |
| `diffDetected` | Whether diff was detected |
| `success` | Operation success (boolean) |
| `confidenceScore` | Confidence score (if applicable) |
| `latencyMs` | Operation latency in milliseconds |
| `error` | Error message (if failed) |

## Incident Input Loading

The `loadIncidentInput` function provides flexible incident loading:

```javascript
const incident = await loadIncidentInput(input, {
  command: 'incident',
  mode: 'fix',
  stage: 'ingest',
  source: 'cli-node',
  sourceLabel: 'custom-label',
  record: true,  // Record in history
});
```

Returns incident object with:
- **source**: Input source identifier
- **raw**: Raw input text
- **payload**: Parsed JSON payload (or null)
- **errorText**: Extracted error text
- **incidentId**: Extracted incident ID
- **sourceType**: Detected source type
- **payloadFormat**: json or text
- **severity**: Inferred severity

## Storage

Incident observability data is stored in:
- **Default**: `~/.errpilot/incident-history.json`
- **Override**: Set `ERRPILOT_INCIDENT_HISTORY_FILE` to use custom path

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_INCIDENT_HISTORY_FILE` | Custom path for incident history file |

## Related Commands

- `errpilot incident` - Process incidents
- `errpilot fix` - Apply fixes
- `errpilot timeline` - Generate timelines
- `errpilot share` - Share incidents
