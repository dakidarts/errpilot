# ErrPilot (Python CLI)

Self-healing runtime incident responder for autonomous diagnosis and guarded fixes.

## Install (local dev)

```bash
pip install -e .
```

## Usage

```bash
errpilot "TypeError: x is not a function"
```

## Runtime Pilot (Phase 2 Parity)

```bash
errpilot pilot start app.log
errpilot pilot start app.log --ai-group --semantic-merge-threshold 0.74
errpilot pilot import docker my-container --ai-group
errpilot pilot stream k8s my-namespace/my-pod --ai-group
errpilot pilot status
errpilot tail --limit 20
errpilot explain last-error --simple
errpilot ci-check app.log --severity critical
```
