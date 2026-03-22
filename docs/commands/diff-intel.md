# `errpilot diff-intel` — Diff Risk Intelligence

Inspect a unified diff and get hunk-level risk scoring, hotspot summaries, and change surface metrics.

---

## Synopsis

```bash
errpilot diff-intel patch.diff
errpilot diff-intel --stdin < patch.diff
git diff | errpilot diff-intel --stdin
errpilot diff-intel patch.diff --risk high --top 10
errpilot diff-intel patch.diff --json
```

---

## Description

`diff-intel` parses unified diffs and emits:

- Per-hunk risk classification (`high`, `medium`, `low`)
- Signal-aware summaries (security-sensitive, destructive-data, runtime-behavior, etc.)
- Aggregates: total hunks, files changed, added/removed lines, hotspot counts
- Ranked hotspots for fast review before apply

This command is available in both Node and Python CLIs.

---

## Options

| Option | Description | Default |
|--------|-------------|---------|
| `--stdin` | Read diff input from stdin | Disabled |
| `--risk <all\|high\|medium\|low>` | Filter hotspot rows by risk | `all` |
| `--top <n>` | Maximum hotspot rows in text output | `8` |
| `--json` | Output structured JSON payload | Disabled |

---

## Example Output (text)

```text
Diff Intelligence Snapshot
Generated: 2026-03-22T12:34:56.000Z
Summary: hunks=3, high=1, medium=1, low=1, files=2, +21/-7

Hotspots:
1. [high] src/auth.ts:48 +6/-1 score=7
   security-sensitive changes, runtime behavior changes
2. [medium] migrations/20260322.sql:1 +3/-0 score=4
   data-destructive operations
```

---

## VS Code Extension Parity

Diff intel is exposed in extension workflows:

- Command Palette: `ErrPilot: Diff Intel Snapshot`
- Sidebar/Panel action button: `Diff Intel`
- Runtime view action button: `Diff Intel`

The command analyzes selected diff text (or full active editor content when no selection exists) and posts a snapshot to the ErrPilot panel.
