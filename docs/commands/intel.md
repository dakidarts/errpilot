# `errpilot intel` — Runtime Intelligence Snapshot

The `intel` command turns pilot runtime events into explicit intelligence outputs:

- SLO burn-rate signal
- incident impact score + blast radius
- memory-backed recommendations

It works in both CLIs (Node + Python) and mirrors the VS Code runtime workflow.

## Quick Start

```bash
# SLO signal from pilot store
errpilot intel slo

# Impact for a specific incident id
errpilot intel impact --incident-id 1761234567890-ab12cd

# Full snapshot (SLO + impact + memory recommendations)
errpilot intel snapshot --for "TypeError: undefined is not a function"
```

## Commands

### `errpilot intel slo`

Compute runtime SLO burn-rate from pilot events.

```bash
errpilot intel slo --target 99.9 --window-hours 24
errpilot intel slo --severity critical --json
```

### `errpilot intel impact`

Compute impact score for an incident scope (latest incident by default).

```bash
errpilot intel impact
errpilot intel impact --incident-id 1761234567890-ab12cd --json
```

### `errpilot intel snapshot`

Build the consolidated runtime intelligence snapshot.

```bash
errpilot intel snapshot
errpilot intel snapshot --for "NullPointerException checkout flow" --top-k 5 --env prod
errpilot intel snapshot --incident-id 1761234567890-ab12cd --json
```

## Options

- `--workspace <path>`: Workspace root for runtime state.
- `--incident-id <id>`: Incident id from pilot store (impact/snapshot).
- `--target <pct>`: SLO target percentage.
- `--window-hours <n>`: SLO lookback window in hours.
- `--severity <level>`: Severity filter for `slo` (`critical|error|warning`).
- `--for <text>`: Memory query override for `snapshot`.
- `--top-k <n>`: Memory matches to consider for `snapshot`.
- `--env <auto|dev|prod>`: Memory environment for `snapshot`.
- `--json`: Structured output.

## VS Code Extension

Use **`ErrPilot: Runtime Intel Snapshot`** from Command Palette, or click **Runtime Intel** in:

- Actions panel
- Runtime Incidents view

The extension computes snapshot output from runtime events + team memory and posts a full report to the result panel.
