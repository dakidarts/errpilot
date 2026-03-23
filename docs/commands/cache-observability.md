# `errpilot cache-observability`

Inspect and manage cache observability history.

## Synopsis

```bash
errpilot cache-observability
errpilot cache-observability --section summary
errpilot cache-observability --section recent --recent 25
errpilot cache-observability --op get --result miss
errpilot cache-observability --clear
errpilot cache-observability --json
```

## Description

The `cache-observability` command provides comprehensive visibility into the response caching system. It tracks cache operations (get/set/clear), hit/miss rates, TTL management, and inventory statistics across all providers, models, and commands.

## Key Options

- `--section <all|summary|providers|models|commands|modes|sources|operations|results|recent|top>` - Specify which observability section to display
- `--op <get|set|clear>` - Filter by cache operation type
- `--result <hit|miss|expired|write|clear|error>` - Filter by operation result
- `--provider <name>` - Filter by provider name
- `--model <name>` - Filter by model name
- `--command <name>` - Filter by command name
- `--mode <name>` - Filter by operation mode
- `--source <name>` - Filter by source identifier
- `--top <n>` - Number of top items to display (default: 5)
- `--recent <n>` - Number of recent history entries to show (default: 25)
- `--clear` - Clear all cache observability history
- `--json` - Output in JSON format

## Sections

### `all` (default)
Displays the complete observability snapshot including summary, all breakdowns, inventory stats, and recent history.

### `summary`
Shows aggregate cache statistics including:
- **totalEvents**: Total cache operations recorded
- **gets**: Total get operations
- **sets**: Total set operations
- **clears**: Total clear operations
- **hits**: Cache hits (found and valid)
- **misses**: Cache misses (not found)
- **expired**: Expired cache entries
- **hitRate**: Cache hit rate (hits/gets ratio)
- **avgPayloadBytes**: Average payload size in bytes
- **providers**: Number of unique providers
- **models**: Number of unique models
- **commands**: Number of unique commands
- **modes**: Number of unique modes
- **sources**: Number of unique sources
- **lastSeen**: Timestamp of most recent operation
- **activeEntries**: Current number of active cache entries
- **inventoryPayloadBytes**: Total bytes across all active entries
- **inventoryAvgPayloadBytes**: Average bytes per active entry

### `providers`
Breakdown by LLM provider (e.g., `openai`, `anthropic`, `ollama`), showing:
- Total operations per provider
- Get/set/clear operation counts
- Hit/miss/expired counts
- Hit rate percentage
- Average payload size

### `models`
Breakdown by model name (e.g., `gpt-4.1-mini`, `claude-3-5-sonnet`), with the same metrics as providers.

### `commands`
Breakdown by command that used caching, useful for identifying which commands benefit most from caching.

### `modes`
Breakdown by operation mode (e.g., `analyze`, `fix`).

### `sources`
Breakdown by source identifier (e.g., `cli-node`, `cli-python`).

### `operations`
Breakdown by operation type (`get`, `set`, `clear`), showing result distribution for each operation.

### `results`
Breakdown by operation result (`hit`, `miss`, `expired`, `write`, `clear`), showing which operations produced each result.

### `recent`
Lists the most recent cache operations with full details:
- Timestamp
- Operation type and result
- Cache key (hashed)
- Provider and model
- Command and mode
- TTL and expiration info
- Payload size
- Error details (if applicable)

### `top`
Shows the top providers, models, commands, and sources ranked by total operations.

## Features

### Cache Key Generation

Cache keys are generated using SHA-256 hashing of:
- Provider name
- Model name
- Prompt version
- System prompt
- User prompt

This ensures stable, reproducible cache keys for identical requests.

### TTL Management

The cache system tracks:
- **TTL (Time To Live)**: Configured expiration time in milliseconds
- **expiresAt**: Absolute expiration timestamp
- **Expired entries**: Automatically pruned and recorded

### Hit Rate Optimization

Monitor and optimize cache performance:
- **Hit Rate**: Ratio of hits to total get operations
- **Miss Analysis**: Identify patterns causing cache misses
- **Expiration Tracking**: Monitor entries that expired before being used

### Inventory Management

Real-time inventory statistics:
- **Active Entries**: Current number of non-expired cache entries
- **Payload Tracking**: Bytes stored per entry and total
- **Set Count**: How many times each key has been updated
- **Last Hit**: When each entry was last accessed

### Comprehensive Filtering

Filter by any combination of:
- **Operation**: get, set, clear
- **Result**: hit, miss, expired, write, clear
- **Provider**: Specific LLM provider
- **Model**: Specific model name
- **Command**: Specific command
- **Mode**: analyze or fix mode
- **Source**: Source identifier

### History Management

- Stores up to 1,500 cache operation events
- Automatic index pruning for expired entries
- JSON export for external analysis
- Clear history with `--clear` flag

## Use Cases

### Monitor Cache Performance
```bash
# Get overall cache statistics
errpilot cache-observability --section summary
```

### Analyze Hit Rates by Provider
```bash
# View cache performance by provider
errpilot cache-observability --section providers
```

### Debug Cache Misses
```bash
# Filter to see only cache misses
errpilot cache-observability --op get --result miss
```

### Track Expired Entries
```bash
# View expired cache entries
errpilot cache-observability --result expired --section recent
```

### Identify High-Value Cache Keys
```bash
# See which commands use caching most
errpilot cache-observability --section commands
```

### Monitor Cache Inventory
```bash
# View current cache inventory stats
errpilot cache-observability --section summary | grep -A 5 "activeEntries"
```

### Export for Analysis
```bash
# Export full cache observability as JSON
errpilot cache-observability --json > cache-metrics.json
```

## Recorded Metrics

Each cache operation records:

| Metric | Description |
|--------|-------------|
| `op` | Operation type: get, set, clear |
| `result` | Operation result: hit, miss, expired, write, clear |
| `key` | Hashed cache key |
| `provider` | LLM provider name |
| `model` | Model name |
| `command` | Command that triggered the operation |
| `mode` | Operation mode (analyze/fix) |
| `source` | Source identifier |
| `ttlMs` | Time-to-live in milliseconds |
| `expiresAt` | Absolute expiration timestamp |
| `payloadBytes` | Size of cached payload in bytes |
| `removedEntries` | Number of entries removed (for clear operations) |
| `reason` | Reason for result (e.g., expiration reason) |
| `error` | Error message (if applicable) |

## Cache Index

The cache maintains an index with:
- **createdAt**: When the key was first created
- **updatedAt**: Last time the key was updated
- **expiresAtMs**: Expiration timestamp in milliseconds
- **setCount**: Number of times the key has been set
- **hitCount**: Number of times the key has been hit
- **lastHitAt**: Timestamp of last cache hit
- **payloadBytes**: Size of the cached value

## Storage

Cache observability data is stored in:
- **Default**: `~/.config/errpilot-cache-observability` (Conf store)
- **Cache Data**: `~/.config/errpilot-cache` (Conf store)
- **Fallback**: In-memory Map if Conf store unavailable
- **Force Fallback**: Set `ERRPILOT_CACHE_FORCE_FALLBACK=1` to use in-memory only

## Environment Variables

| Variable | Description |
|----------|-------------|
| `ERRPILOT_CACHE_FORCE_FALLBACK` | Set to `1` to force in-memory cache (no persistence) |

## Related Commands

- `errpilot cache` - Manage cache operations
- `errpilot batch` - Batch operations that utilize caching
