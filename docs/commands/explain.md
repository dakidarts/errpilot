# `errpilot explain`

Explain the latest runtime failure from pilot storage.

## Usage

```bash
errpilot explain [target] [options]
```

- Default target: `last-error`
- You can also pass a runtime event id.

## Examples

```bash
errpilot explain last-error --simple
errpilot explain --ai --provider openai --model gpt-4.1-mini
errpilot explain --json
```

Options:
- `--simple`: concise root-cause + fix output.
- `--ai`: run provider-backed deeper analysis on stored error block.
- Provider overrides (`--provider`, `--model`, `--api-key`, `--base-url`) are supported.
