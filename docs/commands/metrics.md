# `errpilot metrics`

Display local observability metrics collected by ErrPilot.

## Usage

```bash
errpilot metrics
errpilot metrics --json
errpilot metrics --clear
```

## Options

- `--json`: Print metrics as structured JSON.
- `--clear`: Clear stored metrics after printing.

## Output

The command reports:

- command-level totals, cache-hit rate, average and last duration
- provider-level success rate, average latency, and totals
