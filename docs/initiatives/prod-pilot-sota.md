# ErrPilot Prod Pilot (SOTA Initiative)

Status: in-progress
Scope: Node CLI + Python CLI + VS Code extension runtime production layer

## Goal

Turn ErrPilot from a reactive error CLI into a production runtime companion with daemonized log ingestion, grouped failures, AI explanation, and CI risk gates.

## Deliverables (V1)

- `errpilot pilot start|stop|status`
- `errpilot tail`
- `errpilot explain <id|last-error> [--simple]`
- `errpilot ci-check`
- Runtime event store with grouping + recurrence tracking
- Beautiful runtime output for critical failures
- Python CLI parity for `pilot`, `tail`, `explain`, and `ci-check`
- VS Code command parity for runtime pilot flows

## Extension (next)

- Stream pilot events into VS Code diagnostics panel
- One-click incident drilldown from runtime event id

## Phase 2 (in progress)

- Adapter ingestion: `errpilot pilot import docker|journal|k8s`
- Optional provider-assisted semantic grouping (`--ai-group`)
- VS Code runtime pilot cards (live stream + grouped incidents)
- Sidebar one-click `Apply + Validate` action
