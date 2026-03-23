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

The `telemetry` command provides comprehensive visibility into opt-in telemetry delivery. It tracks all telemetry events, delivery status, success rates, payload sizes, and latency across different environments and event types.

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
- **successRate**: Success rate of delivery attempts (sent/attempts)
- **deliveryRate**: Overall delivery rate (sent/total)
- **avgDurationMs**: Average delivery latency in milliseconds
- **events**: Number of unique event types
- **statuses**: Number of unique status types
- **environments**: Number of unique environments
- **lastSeen**: Timestamp of most recent event

### `events`
Breakdown by event name (e.g., `fix`, `analyze`, `incident`), showing:
- Total events of each type
- Sent, failed, skipped, dropped counts
- Success rate and delivery rate
- Average delivery duration
- Last seen timestamp

### `status`
Breakdown by delivery status:
- **sent**: Successfully delivered
- **failed**: Delivery failed (HTTP error, timeout)
- **skipped**: Skipped (disabled, missing endpoint)
- **dropped**: Dropped (sampling, oversize payload)

### `environments`
Breakdown by environment:
- **dev**: Development environment
- **prod**: Production environment
- Shows event counts and delivery metrics per environment

### `recent`
Lists the most recent telemetry events with full details:
- Timestamp
- Event name
- Delivery status and status group
- Environment
- Endpoint URL
- Provider and model (if applicable)
- Command and mode (if applicable)
- Cached flag
- Duration in milliseconds
- Payload size in bytes
- HTTP status code (if applicable)
- Error message (if failed)
- Source identifier

### `top`
Shows the top events, statuses, and environments ranked by total count.

## Features

### Opt-In Telemetry

Telemetry is opt-in and controlled by configuration:
- **Config**: `telemetry: true` in errpilot config
- **Environment**: `ERRPILOT_TELEMETRY=1` to enable
- **Default**: Disabled if not explicitly configured

### Environment Inference

Automatic environment detection based on context:

| Condition | Environment | Reason |
|-----------|-------------|--------|
| Explicit `dev` or `prod` | As specified | User configuration |
| CI runtime (`CI=true`) | prod | CI/CD pipeline |
| Fix mode execution | prod | Production impact |
| Local provider (Ollama, LM Studio) | dev | Local development |
| Default | dev | Safe default |

### Sampling Support

Configurable sampling rate to reduce telemetry volume:
- **Sample Rate**: 0.0 to 1.0 (default: 1.0 = all events)
- **Random Sampling**: Uniform random distribution
- **Record All**: Skipped/dropped events still recorded locally

### Payload Size Limits

Automatic payload size validation:
- **Max Payload**: Configurable limit (default: 24KB)
- **Oversize Detection**: Drop and record oversized payloads
- **Byte Counting**: Accurate UTF-8 byte length calculation

### Timeout Management

Configurable request timeouts:
- **Default Timeout**: 2000ms (2 seconds)
- **Minimum Timeout**: 250ms
- **AbortSignal**: Uses AbortSignal.timeout for clean cancellation

### Status Classification

Events are classified into status groups:

| Status | Group | Description |
|--------|-------|-------------|
| `sent` | sent | Successfully delivered |
| `failed` | failed | Delivery failed |
| `skipped_disabled` | skipped | Telemetry disabled |
| `skipped_missing_endpoint` | skipped | No endpoint configured |
| `dropped_sampled` | dropped | Dropped by sampling |
| `dropped_oversize` | dropped | Payload too large |

### Comprehensive Filtering

Filter by any combination of:
- **Event**: Specific event name
- **Status**: Delivery status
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

### Debug Environment Issues
```bash
# Filter to production events
errpilot telemetry --environment prod
```

### Monitor Sampling Impact
```bash
# View dropped events
errpilot telemetry --status dropped --section recent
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
| `environment` | Environment: dev, prod |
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

## Telemetry API

### `sendTelemetry(event, payload, overrides)`

Send a telemetry event:

```javascript
const sent = await sendTelemetry('fix', {
  language: 'python',
  errorType: 'TypeError',
  confidenceScore: 0.85,
}, {
  enabled: true,
  endpoint: 'https://telemetry.example.com/ingest',
  environment: 'prod',
  timeoutMs: 3000,
  sampleRate: 0.5,
  maxPayloadBytes: 32000,
  source: 'cli-node',
});
```

Returns `true` if sent successfully, `false` otherwise.

### `resolveTelemetrySettings(overrides)`

Resolve telemetry configuration with priority:
1. Explicit overrides
2. Environment variables
3. Config file
4. Defaults

### `inferTelemetryEnvironment(options)`

Infer environment from context:

```javascript
const env = inferTelemetryEnvironment({
  requestedEnvironment: 'auto',
  event: 'fix',
  payload: { mode: 'fix', provider: 'ollama' },
});
// Returns: { environment: 'dev', reason: 'local-provider' }
```

## Configuration

### Config File Options

```yaml
telemetry: true
telemetryEndpoint: https://telemetry.example.com/ingest
telemetryEnvironment: auto
telemetryTimeoutMs: 2000
telemetrySampleRate: 1.0
telemetryMaxPayloadBytes: 24000
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ERRPILOT_TELEMETRY` | Enable telemetry (1/0, true/false) | false |
| `ERRPILOT_TELEMETRY_URL` | Telemetry endpoint URL | - |
| `ERRPILOT_TELEMETRY_ENDPOINT` | Alternative endpoint variable | - |
| `ERRPILOT_TELEMETRY_ENV` | Environment (dev/prod/auto) | auto |
| `ERRPILOT_TELEMETRY_TIMEOUT_MS` | Request timeout in ms | 2000 |
| `ERRPILOT_TELEMETRY_SAMPLE_RATE` | Sampling rate (0.0-1.0) | 1.0 |
| `ERRPILOT_TELEMETRY_MAX_PAYLOAD_BYTES` | Max payload size | 24000 |

## Storage

Telemetry observability data is stored in:
- **Default**: `~/.config/errpilot-telemetry` (Conf store)
- **Fallback**: In-memory Map if Conf store unavailable

## Related Commands

- `errpilot config` - Configure telemetry settings
