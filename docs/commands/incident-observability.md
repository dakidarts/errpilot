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

## Key Options

- `--section <all|summary|stages|source-types|providers|models|commands|sources|recent|top>`
- `--stage <ingest|fix|timeline|share|preview>`
- `--source-type <url|file|raw|stdin>`
- `--provider <name>`
- `--model <name>`
- `--command <name>`
- `--mode <name>`
- `--source <name>`
- `--success <true|false>`
- `--top <n>`
- `--recent <n>`
- `--clear`
- `--json`
