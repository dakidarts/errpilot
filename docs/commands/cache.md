# `errpilot cache` — Manage Cache

**Manage response cache entries and inspect cache observability.**

---

## Synopsis

```bash
errpilot cache clear
errpilot cache-observability [options]
```

---

## Description

The cache subsystem now has two command surfaces:

- `errpilot cache clear` for clearing cached responses.
- `errpilot cache-observability` for inspecting hit/miss/write behavior over time.

**Subcommands:**

| Command | Description |
|---------|-------------|
| `cache clear` | Clear the response cache |
| `cache-observability` | Inspect cache hit/miss/write history |

---

## Usage

### Clear Cache

```bash
errpilot cache clear
```

### Inspect Cache Observability

```bash
errpilot cache-observability --section summary
errpilot cache-observability --section recent --json
errpilot cache-observability --clear
```

---

## How Caching Works

ErrPilot caches LLM responses to:

- Speed up repeat error analysis
- Reduce API calls
- Save costs

Cache is enabled by default with a 48-hour TTL.

---

## Cache Options

Cache behavior can be controlled via:

### Configuration

```bash
# Enable/disable cache
errpilot config set cache true
errpilot config set cache false

# Set cache TTL (hours)
errpilot config set cacheTtlHours 48
```

### Command-Line Flags

```bash
# Disable cache for single command
errpilot --no-cache "error"

# Set custom TTL
errpilot --cache-ttl 6 "error"
```

---

## Examples

### Clear Cache

```bash
errpilot cache clear
```

### Disable Cache Temporarily

```bash
errpilot --no-cache "error"
```

### Set Cache TTL

```bash
errpilot config set cacheTtlHours 24
```

---

## When to Clear Cache

Clear the cache when:

- You've updated your provider configuration
- You want fresh analysis with a new model
- You're debugging issues
- You've changed prompt templates

---

## Cache Location

Cache is stored in a platform-specific location:

| Platform | Location |
|----------|----------|
| macOS | `~/Library/Application Support/errpilot/cache` |
| Linux | `~/.cache/errpilot` |
| Windows | `%LOCALAPPDATA%\errpilot\cache` |

---

## Tips

### Check Cache Status

```bash
errpilot config get cache
```

### Disable for CI

In CI environments, you may want to disable cache:

```bash
errpilot --no-cache "error"
```

### Faster Repeat Analysis

Keep cache enabled for faster repeat analysis:

```bash
# First analysis (cached)
errpilot "error"

# Second analysis (instant, from cache)
errpilot "error"
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot config`](config.md) | Configure cache settings |
| `errpilot cache-observability` | Inspect cache hit/miss/write trends |
| [`errpilot diagnose`](diagnose.md) | Run diagnostics |

---

## Troubleshooting

### Stale Results

Clear the cache:

```bash
errpilot cache clear
```

### Cache Not Working

Check cache is enabled:

```bash
errpilot config get cache
```

---

## Next Steps

- [Configuration Guide](../configuration.md) — Configure cache settings
- [CLI Reference](../cli-reference.md) — All command-line options
- [Diagnose Command](diagnose.md) — Run diagnostics

---

<div align="center">

**Need fresh analysis?** Clear cache with `errpilot cache clear` 🧹

</div>
