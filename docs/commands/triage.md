# `errpilot triage`

Inspect and manage multi-agent triage observability history.

## Synopsis

```bash
errpilot triage
errpilot triage --section summary
errpilot triage --section recent --recent 25
errpilot triage --provider openai --profile deep
errpilot triage --clear
errpilot triage --json
```

## Key Options

- `--section <all|summary|providers|modes|profiles|environments|recent|top>`
- `--provider <name>`
- `--model <name>`
- `--mode <analyze|fix>`
- `--profile <auto|lean|standard|deep>`
- `--environment <auto|dev|prod>`
- `--top <n>`
- `--recent <n>`
- `--clear`
- `--json`
