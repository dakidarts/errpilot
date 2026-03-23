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

## Key Options

- `--section <all|summary|events|status|environments|recent|top>`
- `--event <name>`
- `--status <sent|failed|skipped|dropped>`
- `--environment <dev|prod|auto>`
- `--top <n>`
- `--recent <n>`
- `--clear`
- `--json`
