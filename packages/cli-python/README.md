# ErrPilot (Python CLI)

AI-powered CLI to explain errors and suggest fixes.

## Install (local dev)

```bash
pip install -e .
```

## Usage

```bash
errpilot "TypeError: x is not a function"
```

## Runtime Pilot (Phase 1 Parity)

```bash
errpilot pilot start app.log
errpilot pilot status
errpilot tail --limit 20
errpilot explain last-error --simple
errpilot ci-check app.log --severity critical
```
