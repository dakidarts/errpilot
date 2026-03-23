# `errpilot telemetry`

Inspect and manage telemetry delivery observability history.

## Synopsis

```bash
errpilot telemetry
errpilot telemetry --section summary
errpilot telemetry --section recent --recent 25
errpilot telemetry --event fix --status failed
errpilot telemetry --clear
errpilot telemetry --json
```

## Description

The `telemetry` command provides comprehensive visibility into opt-in telemetry delivery. It tracks all telemetry events, delivery status, success rates, and payload statistics across different environments and event types.

## Key Options

- `--section <all|summary|events|status|environments|recent|top>` - Specify which observability section to display
- `--event <name>` - Filter by event name
- `--status <sent|failed|skipped|dropped>` - Filter by delivery status
- `--environment <dev|prod|auto>` - Filter by environment
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all telemetry observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, breakdowns by all dimensions, and recent history.

### `summary`
Shows aggregate telemetry statistics including:
- **total**: Total telemetry events recorded
- **sent**: Successfully delivered events
- **failed**: Failed delivery attempts
- **skipped**: Events skipped (disabled, missing endpoint)
- **dropped**: Events dropped (sampling, oversize)
- **attempts**: Total delivery attempts (sent + failed)
- **successRate**: Success rate of delivery attempts
- **deliveryRate**: Ratio of sent events to total events
- **avgDurationMs**: Average delivery duration in milliseconds
- **events**: Number of unique event types
- **statuses**: Number of unique status types
- **environments**: Number of unique environments
- **lastSeen**: Timestamp of most recent event

### `events`
Breakdown by event name (e.g., `fix`, `analyze`, `incident`), showing:
- Total events of this type
- Sent, failed, skipped, dropped counts
- Success rate
- Average delivery duration
- Last seen timestamp

### `status`
Breakdown by delivery status:
- **sent**: Successfully delivered
- **failed**: Delivery failed (HTTP error, network issue)
- **skipped**: Skipped (disabled, missing endpoint)
- **dropped**: Dropped (sampling, oversize payload)

### `environments`
Breakdown by environment:
- **dev**: Development environment
- **prod**: Production environment
- **auto**: Auto-detected environment

Each shows event counts, delivery stats, and success rates.

### `recent`
Lists the most recent telemetry events with full details:
- Timestamp
- Event name
- Delivery status and group
- Environment
- Endpoint URL
- Provider and model (if applicable)
- Command and mode (if applicable)
- Cached flag
- Duration in milliseconds
- Payload size in bytes
- HTTP status code
- Error message (if failed)
- Source identifier

### `top`
Shows the top events, statuses, and environments ranked by total count.

## Features

### Environment Inference

Automatic environment detection based on runtime signals:

| Signal | Environment | Reason |
|--------|-------------|--------|
| `CI=true` or CI in event/mode | prod | ci-runtime |
| mode=fix or event=fix | prod | fix-mode |
| provider=ollama/lmstudio | dev | local-provider |
| NODE_ENV=production | prod | environment-vars |
| KUBERNETES_SERVICE_HOST | prod | runtime-platform |
| Default | dev | default-dev |

### Status Groups

Events are categorized into status groups:
- **sent**: Successfully delivered (status = 'sent')
- **failed**: Delivery failed (status = 'failed')
- **skipped**: Skipped delivery (status starts with 'skipped_')
- **dropped**: Dropped before sending (status starts with 'dropped_')
- **other**: All other statuses

### Sampling Support

Configurable sample rate for telemetry:
- **sampleRate**: 0.0 to 1.0 (default: 1.0 = send all)
- Random sampling applied before sending
- Dropped events recorded with status 'dropped_sampled'

### Payload Size Limits

Automatic payload size validation:
- **maxPayloadBytes**: Maximum payload size (default: 24,000 bytes)
- Oversize payloads dropped with status 'dropped_oversize'
- Payload size recorded for each event

### Timeout Management

Configurable request timeout:
- **timeoutMs**: Request timeout in milliseconds (default: 2,000ms)
- Minimum timeout: 250ms
- Timeout failures recorded with error message

### Comprehensive Filtering

Filter by any combination of:
- **Event**: Specific event name
- **Status**: Specific delivery status
- **Environment**: dev, prod, or auto

### History Management

- Stores up to 1,000 telemetry events
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Telemetry Health
```bash
# Get overall telemetry statistics
errpilot telemetry --section summary
```

### Analyze Delivery Failures
```bash
# View failed deliveries
errpilot telemetry --status failed --section recent
```

### Track Event Types
```bash
# See breakdown by event type
errpilot telemetry --section events
```

### Monitor Environment Distribution
```bash
# View events by environment
errpilot telemetry --section environments
```

### Debug Specific Events
```bash
# Filter to fix events
errpilot telemetry --event fix --section recent
```

### Export for Analysis
```bash
# Export full telemetry data as JSON
errpilot telemetry --json > telemetry-metrics.json
```

## Recorded Metrics

Each telemetry event records:

| Metric | Description |
|--------|-------------|
| `event` | Event name (e.g., fix, analyze, incident) |
| `status` | Delivery status |
| `group` | Status group: sent, failed, skipped, dropped, other |
| `environment` | Target environment: dev, prod |
| `endpoint` | Telemetry endpoint URL |
| `provider` | LLM provider (if applicable) |
| `model` | Model name (if applicable) |
| `command` | Command name (if applicable) |
| `mode` | Operation mode (if applicable) |
| `cached` | Whether response was cached (boolean or null) |
| `durationMs` | Request duration in milliseconds |
| `payloadBytes` | Payload size in bytes |
| `httpStatus` | HTTP response status code |
| `error` | Error message (if failed) |
| `source` | Source identifier |

## Telemetry Sending API

### `sendTelemetry(event, payload, overrides)`

Send a telemetry event with full control:

```javascript
const sent = await sendTelemetry('fix', {
  provider: 'openai',
  model: 'gpt-4.1-mini',
  command: 'fix',
  mode: 'fix',
  cached: false,
  ci: true,
}, {
  enabled: true,
  endpoint: 'https://telemetry.example.com/ingest',
  environment: 'prod',
  timeoutMs: 3000,
  sampleRate: 0.5,
  maxPayloadBytes: 30000,
  source: 'cli-node',
});
```

Returns `true` if sent successfully, `false` otherwise.

### Configuration Resolution

Telemetry settings resolved in order:
1. Explicit overrides in `sendTelemetry` call
2. Environment variables
3. Config file settings
4. Defaults

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ERRPILOT_TELEMETRY` | Enable/disable telemetry (1/0, true/false) | config value |
| `ERRPILOT_TELEMETRY_URL` | Telemetry endpoint URL | - |
| `ERRPILOT_TELEMETRY_ENDPOINT` | Alternative endpoint variable | - |
| `ERRPILOT_TELEMETRY_ENV` | Target environment (dev/prod/auto) | auto |
| `ERRPILOT_TELEMETRY_TIMEOUT_MS` | Request timeout in ms | 2000 |
| `ERRPILOT_TELEMETRY_SAMPLE_RATE` | Sample rate (0.0-1.0) | 1.0 |
| `ERRPILOT_TELEMETRY_MAX_PAYLOAD_BYTES` | Max payload size in bytes | 24000 |

### Config File Settings

```yaml
telemetry: true
telemetryEndpoint: https://telemetry.example.com/ingest
telemetryEnvironment: auto
telemetryTimeoutMs: 2000
telemetrySampleRate: 1.0
telemetryMaxPayloadBytes: 24000
```

## Skip Reasons

Events may be skipped for various reasons:

| Status | Reason |
|--------|--------|
| `skipped_disabled` | Telemetry disabled |
| `skipped_missing_endpoint` | No endpoint configured |
| `dropped_sampled` | Random sampling |
| `dropped_oversize` | Payload exceeds size limit |

## Storage

Telemetry observability data is stored in:
- **Default**: `~/.config/errpilot-telemetry` (Conf store)
- **Fallback**: In-memory Map if Conf store unavailable

## Related Commands

- `errpilot fix` - Apply fixes (sends telemetry)
- `errpilot incident` - Process incidents (sends telemetry)
