# `errpilot metrics` — Observability Snapshot

**Inspect local provider and command telemetry collected by ErrPilot across analyze/fix/runtime workflows.**

---

## Synopsis

```bash
errpilot metrics
errpilot metrics --section summary
errpilot metrics --section providers --top 10
errpilot metrics --provider openai --command fix
errpilot metrics --json
errpilot metrics --clear
```

---

## Description

`errpilot metrics` reports local observability signals recorded by ErrPilot:

- Provider success/failure rates and latency percentiles (`p50`, `p95`)
- Command throughput, cache-hit rates, and execution duration percentiles
- Aggregated summary signals (overall success/cache rates, busiest provider/command)
- Top-N rollups for quick triage

The same command surface is supported in both Node and Python CLIs.

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--section <all|summary|providers|commands|top>` | Restrict output to one section | `all` |
| `--top <n>` | Top rows returned for list sections | `5` |
| `--provider <name>` | Filter provider rows by case-insensitive name match | — |
| `--command <name>` | Filter command rows by case-insensitive name match | — |
| `--json` | Emit structured JSON output | Disabled |
| `--clear` | Clear persisted metrics after printing | Disabled |

---

## Examples

### Quick snapshot

```bash
errpilot metrics
```

Shows summary + top providers + top commands + detailed provider/command breakdown.

### Summary only

```bash
errpilot metrics --section summary
```

Useful in CI logs and quick health checks.

### Focus on specific provider or command

```bash
errpilot metrics --provider openai
errpilot metrics --command fix
```

### Machine-readable output

```bash
errpilot metrics --section top --top 3 --json
```

### Reset counters

```bash
errpilot metrics --clear
```

---

## Output fields

### Summary

- `totalProviderCalls`, `overallProviderSuccessRate`, `avgProviderLatencyMs`
- `totalCommandRuns`, `overallCacheHitRate`, `avgCommandDurationMs`
- `busiestProvider`, `busiestCommand`
- `lastProviderSeen`, `lastCommandSeen`

### Provider rows

- `total`, `success`, `failure`, `successRate`
- `avgLatencyMs`, `lastLatencyMs`, `latencyP50Ms`, `latencyP95Ms`
- `modelCount`, `lastModel`, `lastSeen`

### Command rows

- `total`, `cached`, `cacheHitRate`
- `avgDurationMs`, `lastDurationMs`, `durationP50Ms`, `durationP95Ms`
- `providerCount`, `modelCount`, `lastSeen`

---

## VS Code extension parity

The VS Code extension Diagnostics view now exposes the same telemetry workflow:

- **Metrics Snapshot** button in Diagnostics
- **Clear Metrics** button in Diagnostics
- Command Palette:
  - `ErrPilot: Metrics Snapshot`
  - `ErrPilot: Clear Metrics`

Metrics snapshots are rendered directly in the Diagnostics panel with the active checker status line.
