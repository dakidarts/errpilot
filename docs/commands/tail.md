# `errpilot tail`

Show recent runtime failures from the pilot event store.

## Usage

```bash
errpilot tail [source] [options]
```

## Examples

```bash
errpilot tail
errpilot tail app.log --limit 50
errpilot tail --severity critical
errpilot tail --json
```

If `source` is provided, ErrPilot ingests that log first, then prints recent events.
