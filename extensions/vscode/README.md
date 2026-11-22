# ErrPilot

![ErrPilot Runtime Hero](media/img/vsc-banner.jpg)

**Your self-healing runtime incident responder inside VS Code.**

ErrPilot turns runtime failures into an autonomous, developer-first workflow:
- detect incidents from terminal and logs
- explain root cause with confidence signals
- generate guarded patches with rollback strategy
- run validation loops before shipping fixes

## Why teams install ErrPilot

- Runtime-aware AI triage in-editor, not in disconnected dashboards
- Incident-first workflow: logs, traces, and payloads to reproducible fixes
- Guarded automation with policy checks, confidence calibration, and validation
- Cross-workspace memory of past accepted and rejected fixes
- Production-ready controls for providers, prompts, MCP, RAG, and clustering
- SIGNAL PANEL interface: a diagnostic instrument aesthetic with zero gradients — flat LEDs, hairline typography, and diff-colored instrument readouts

## SOTA workflows

### 1) Analyze errors from code, file, or logs
- `ErrPilot: Analyze Selection`
- `ErrPilot: Analyze File`
- `ErrPilot: Analyze Log File`

### 2) Runtime incident operations
- `ErrPilot: Pilot Start (Ingest Log)`
- `ErrPilot: Pilot Tail`
- `ErrPilot: Pilot Tail Live Feed`
- `ErrPilot: Pilot Explain Last Error`
- `ErrPilot: Runtime Intel Snapshot`
- `ErrPilot: Incident Timeline`
- `ErrPilot: Share Incident Report`

### 3) Autonomous fixing and validation
- `ErrPilot: Fix with ErrPilot`
- `ErrPilot: Self Heal`
- `ErrPilot: Patch Preview`
- `ErrPilot: Diff Intel Snapshot`
- `ErrPilot: Attach + Autopatch`

### 4) Team intelligence and governance
- `ErrPilot: Memory Suggest`
- `ErrPilot: Run Eval Bench`
- `ErrPilot: Show Eval Report`
- `ErrPilot: Metrics Snapshot`
- `ErrPilot: Clear Metrics`
- `ErrPilot: Pilot CI Check`
- `ErrPilot: Providers Doctor`

## Extension surfaces

- **Activity Bar**: dedicated ErrPilot workspace with diagnostics, runtime, providers, settings, and prompts.
- **Status Bar**: one-click open panel, live work-state signals, trust/apply hints.
- **Webview Panels**: richer diagnostics, runtime clustering, metrics snapshots, and workflow controls.
- **Command Palette**: full incident-to-fix command set for day-to-day engineering.

## Key capabilities

- **Unified runtime ingestion**: stream and inspect incidents from logs and live feeds.
- **Multi-agent triage lanes**: root cause, fix strategy, and risk review with consensus.
- **Codebase-aware context**: prompt templates + optional RAG + MCP tool calling.
- **Self-healing loops**: propose patch -> apply -> validate -> retry with caps and rollback.
- **Confidence-calibrated output**: explain uncertainty and why confidence changed.
- **Policy guardrails**: security, license, and style checks before patch application.

## Quick start

1. Install the extension.
2. Open a trusted workspace. VS Code keeps ErrPilot disabled in Restricted Mode because it reads project files and works with code fixes.
3. Open Command Palette and run `ErrPilot: Quickstart`.
4. Run your app and trigger an error.
5. Open `ErrPilot: Runtime Incidents` or click the ErrPilot status bar item.
6. Use `ErrPilot: Self Heal` or `ErrPilot: Patch Preview` to move from incident to validated fix.

## Configuration highlights

Configure from VS Code Settings (`errpilot.*`):
- model/provider routing and auth
- provider fallback chain (`providerFallbacks`) and auto fallback mode (`providerAutoFallback`)
- MCP server configs per workspace
- RAG and prompt-template behavior
- runtime semantic clustering thresholds
- self-heal limits and validation command
- autopatch policy profile and confidence controls
- policy and redaction safeguards

## Build from source

```bash
cd extensions/vscode
npm install
npm run build
```

## Mission

ErrPilot brings production-grade runtime intelligence directly into the editor so teams can resolve critical failures faster, safer, and with less guesswork.
