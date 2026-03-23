# `errpilot confidence`

Inspect and manage confidence calibration history.

## Synopsis

```bash
errpilot confidence
errpilot confidence --section summary
errpilot confidence --section recent --recent 25
errpilot confidence --provider openai --model gpt-4.1-mini
errpilot confidence --clear
errpilot confidence --json
```

## Key Options

- `--section <all|summary|providers|models|languages|commands|recent|top>`
- `--provider <name>`
- `--model <name>`
- `--language <name>`
- `--command <name>`
- `--success <true|false>`
- `--top <n>`
- `--recent <n>`
- `--clear`
- `--json`
