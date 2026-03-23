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

## Key Options

- `--section <all|summary|providers|models|commands|modes|sources|operations|results|recent|top>`
- `--op <get|set|clear>`
- `--result <hit|miss|expired|write|clear|error>`
- `--provider <name>`
- `--model <name>`
- `--command <name>`
- `--mode <name>`
- `--source <name>`
- `--top <n>`
- `--recent <n>`
- `--clear`
- `--json`
