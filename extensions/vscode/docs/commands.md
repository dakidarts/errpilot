# ErrPilot VS Code Commands

**Complete reference for all VS Code commands.**

---

## Table of Contents

- [Analysis Commands](#analysis-commands)
- [Fix Commands](#fix-commands)
- [Panel Commands](#panel-commands)
- [Provider Commands](#provider-commands)
- [Runtime Pilot Commands](#runtime-pilot-commands)
- [Utility Commands](#utility-commands)
- [Keyboard Shortcuts](#keyboard-shortcuts)

---

## Analysis Commands

### `ErrPilot: Analyze Selection`

**Command ID:** `errpilot.analyzeSelection`

Analyzes the selected text or current line for errors.

**Usage:**
1. Select an error message or problematic code
2. Run the command from the Command Palette
3. View the analysis in the ErrPilot panel

**Context Menu:** Available on text selection in editor

**CodeLens:** Appears on lines containing error patterns

---

### `ErrPilot: Analyze File`

**Command ID:** `errpilot.analyzeFile`

Analyzes the entire active file for errors.

**Usage:**
1. Open a file in the editor
2. Run the command from the Command Palette
3. View the analysis in the ErrPilot panel

**Best for:** Full-file error scanning and review

---

### `ErrPilot: Analyze Log File`

**Command ID:** `errpilot.analyzeLog`

Analyzes a log file for errors.

**Usage:**
1. Run the command from the Command Palette
2. Select a log file (`.log`, `.txt`, or any file)
3. View the analysis in the ErrPilot panel

**Best for:** Build logs, test output, runtime error logs

---

### `ErrPilot: Summarize Terminal`

**Command ID:** `errpilot.summarizeTerminal`

Summarizes the captured terminal output.

**Usage:**
1. Run commands in the integrated terminal
2. Run the command from the Command Palette
3. View the summary in the ErrPilot panel

**Auto Summary:** When enabled, automatically summarizes terminal output when errors are detected

**Settings:**
- `errpilot.terminalCapture` — Enable terminal capture
- `errpilot.terminalAutoSummary` — Enable auto summaries
- `errpilot.terminalAutoCooldownMs` — Cooldown between summaries
- `errpilot.terminalAutoNotify` — Show notification when ready

---

## Fix Commands

### `ErrPilot: Fix with ErrPilot`

**Command ID:** `errpilot.fixWithErrpilot`

Generates a fix for the selected error or problematic code.

**Usage:**
1. Select an error message or code
2. Run the command from the Command Palette
3. Review the diff preview
4. Click "Apply" to apply the patch

**Features:**
- Unified diff preview
- File-specific patch viewing
- One-click apply to workspace

**CodeLens:** Appears on lines containing error patterns

---

### `ErrPilot: Fix Project`

**Command ID:** `errpilot.fixProject`

Analyzes the entire project and suggests fixes.

**Usage:**
1. Run the command from the Command Palette
2. Describe the goal or problem
3. View project-wide suggestions

**Best for:** Code review, refactoring, bug hunting

---

### `ErrPilot: Fix PWD`

**Command ID:** `errpilot.fixPwd`

Fixes specific files or directories in the current workspace.

**Usage:**
1. Run the command from the Command Palette
2. Select files and/or directories
3. Choose auto-discover option
4. Describe the goal
5. View fix suggestions

**Best for:** Targeted fixes in specific parts of the codebase

---

### `ErrPilot: Live Fix (Watch Log)`

**Command ID:** `errpilot.liveFix`

Watches a log file and continuously refreshes fixes and diffs.

**Usage:**
1. Run the command from the Command Palette
2. Choose a log file to watch
3. Optional safe auto‑apply for tiny diffs

**Stop Live Fix:**
- Run `ErrPilot: Stop Live Fix` (`errpilot.stopLiveFix`)

---

### `ErrPilot: Live Fix (Watch Log)`

**Command ID:** `errpilot.liveFix`

Watches a log file and updates fixes automatically.

**Usage:**
1. Run the command from the Command Palette
2. Select a log file to watch
3. Choose auto-apply preference:
   - **No (Recommended)** — Manual review
   - **Yes (tiny fixes only)** — Auto-apply safe, small fixes

**Features:**
- Automatic refresh on log changes
- Safe auto-apply for tiny changes
- Real-time status updates

**Settings:**
- `errpilot.liveFixMaxLines` — Max lines for auto-apply

---

### `ErrPilot: Stop Live Fix`

**Command ID:** `errpilot.stopLiveFix`

Stops the active Live Fix watcher.

**Usage:**
1. Run the command from the Command Palette
2. Live Fix stops watching the log file

---

### `ErrPilot: Batch Log Summary`

**Command ID:** `errpilot.batchSummary`

Analyzes multiple log files and provides a summary.

**Usage:**
1. Run the command from the Command Palette
2. Select multiple log files
3. View grouped summary by root cause

**Best for:** CI/CD logs, multiple test runs, build analysis

---

## Runtime Pilot Commands

### `ErrPilot: Pilot Start (Ingest Log)`

**Command ID:** `errpilot.pilotStart`

Ingests a runtime log file into the workspace pilot store and groups recurring failures.

---

### `ErrPilot: Pilot Tail`

**Command ID:** `errpilot.pilotTail`

Shows recent runtime events from the workspace pilot store.

---

### `ErrPilot: Pilot Explain Last Error`

**Command ID:** `errpilot.pilotExplainLastError`

Displays root cause and suggested fix for the latest runtime event.

---

### `ErrPilot: Pilot CI Check`

**Command ID:** `errpilot.pilotCiCheck`

Runs runtime-aware CI checks against selected logs and flags recurring known patterns.

---

### `Apply + Validate` (Sidebar Quick Action)

Runs the self-heal loop directly from sidebar: generate patch, apply, run validation command, rollback/retry when needed.

---

## Panel Commands

### `ErrPilot: Open Panel`

**Command ID:** `errpilot.openPanel`

Opens the main ErrPilot analysis panel.

**Usage:**
1. Run the command from the Command Palette
2. The panel opens in the editor area

**Shortcut:** Click the ErrPilot status bar item

---

### `ErrPilot: Settings`

**Command ID:** `errpilot.openSettings`

Opens the ErrPilot settings view.

**Usage:**
1. Run the command from the Command Palette
2. Configure extension settings

**Also:** Available in the activity bar sidebar

---

### `ErrPilot: Set API Key`

**Command ID:** `errpilot.setApiKey`

Stores the selected provider's API key in VS Code SecretStorage (the OS
keychain). Keys are never written to `settings.json`. Leave the prompt empty to
clear the stored key.

---

### `ErrPilot: Clear API Key`

**Command ID:** `errpilot.clearApiKey`

Removes the stored API key from SecretStorage after confirmation.

---

### `ErrPilot: Providers Panel`

**Command ID:** `errpilot.openProviders`

Opens the providers management view.

**Usage:**
1. Run the command from the Command Palette
2. View and configure AI providers

**Also:** Available in the activity bar sidebar

---

### `ErrPilot: Diagnostics`

**Command ID:** `errpilot.openDiagnostics`

Opens the diagnostics view.

**Usage:**
1. Run the command from the Command Palette
2. View editor diagnostics and errors

**Also:** Available in the activity bar sidebar

---

### `ErrPilot: Prompt Templates`

**Command ID:** `errpilot.openPrompts`

Opens the prompt templates view.

**Usage:**
1. Run the command from the Command Palette
2. Browse and apply prompt templates

**Also:** Available in the activity bar sidebar

---

## Provider Commands

### `ErrPilot: Providers Doctor`

**Command ID:** `errpilot.providersDoctor`

Tests provider connectivity and model availability.

**Usage:**
1. Run the command from the Command Palette
2. View connectivity results

**Checks:**
- Provider connectivity
- Model availability
- API authentication
- Response latency

**Best for:** Troubleshooting provider issues

---

### `ErrPilot: Quickstart`

**Command ID:** `errpilot.quickstart`

Runs the quickstart tutorial.

**Usage:**
1. Run the command from the Command Palette
2. Follow the interactive tutorial

**Includes:**
- Self-diagnostic
- Sample error analysis
- Feature walkthrough

**Best for:** First-time users

---

## Utility Commands

### Diagnostics Snapshot Commands

These commands are available from both the Command Palette and the Diagnostics panel action bar.

| Command ID | Purpose |
|------------|---------|
| `errpilot.metricsSnapshot` / `errpilot.metricsClear` | Metrics observability snapshot / clear |
| `errpilot.cacheSnapshot` / `errpilot.cacheClear` | Cache observability snapshot / clear |
| `errpilot.contextSnapshot` / `errpilot.contextClear` | Context observability snapshot / clear |
| `errpilot.summarySnapshot` / `errpilot.summaryClear` | Summary observability snapshot / clear |
| `errpilot.batchSnapshot` / `errpilot.batchClear` | Batch observability snapshot / clear |
| `errpilot.incidentSnapshot` / `errpilot.incidentClear` | Incident observability snapshot / clear |
| `errpilot.confidenceSnapshot` / `errpilot.confidenceClear` | Confidence observability snapshot / clear |
| `errpilot.triageSnapshot` / `errpilot.triageClear` | Triage observability snapshot / clear |
| `errpilot.telemetrySnapshot` / `errpilot.telemetryClear` | Telemetry observability snapshot / clear |
| `errpilot.redactSnapshot` / `errpilot.redactClear` | Redaction observability snapshot / clear |
| `errpilot.pluginsSnapshot` / `errpilot.pluginsClear` | Plugin observability snapshot / clear |
| `errpilot.rollbackSnapshot` / `errpilot.rollbackClear` | Rollback observability snapshot / clear |

---

### `ErrPilot: Plugin Snapshot`

**Command ID:** `errpilot.pluginsSnapshot`

Renders plugin observability snapshot (summary + top/recent breakdowns) directly in the diagnostics panel.

**Usage:**
1. Run the command from the Command Palette, or click `Plugin Snapshot` in Diagnostics
2. Review plugin match/return/success metrics by source/language/plugin

---

### `ErrPilot: Clear Plugin History`

**Command ID:** `errpilot.pluginsClear`

Clears plugin observability history and posts a fresh empty snapshot.

**Usage:**
1. Run the command from the Command Palette, or click `Clear Plugins` in Diagnostics
2. Confirm the status line updates to `Plugins: no history yet.`

---

### `ErrPilot: Rollback Snapshot`

**Command ID:** `errpilot.rollbackSnapshot`

Renders rollback observability snapshot (extract/capture/restore activity) in the diagnostics panel.

**Usage:**
1. Run the command from the Command Palette, or click `Rollback Snapshot` in Diagnostics
2. Review rollback operation rates, touched files, and restore/remove totals

---

### `ErrPilot: Clear Rollback History`

**Command ID:** `errpilot.rollbackClear`

Clears rollback observability history and posts a fresh empty snapshot.

**Usage:**
1. Run the command from the Command Palette, or click `Clear Rollback` in Diagnostics
2. Confirm the status line updates to `Rollback: no history yet.`

---

### Workspace Trust

**Command ID:** `workbench.trust.manage`

Opens VS Code's workspace trust controls. ErrPilot stays disabled until the workspace is trusted.

**Usage:**
1. Run the command from the Command Palette, or open Workspace Trust from VS Code's Restricted Mode banner
2. Review and trust the project folder

**Required for:** Activating ErrPilot and applying patches to workspace files

---

## Keyboard Shortcuts

The extension does not define default keyboard shortcuts, but you can add custom ones in `keybindings.json`:

```json
[
  {
    "key": "ctrl+shift+e",
    "mac": "cmd+shift+e",
    "command": "errpilot.openPanel"
  },
  {
    "key": "ctrl+shift+a",
    "mac": "cmd+shift+a",
    "command": "errpilot.analyzeSelection"
  },
  {
    "key": "ctrl+shift+f",
    "mac": "cmd+shift+f",
    "command": "errpilot.fixWithErrpilot"
  },
  {
    "key": "ctrl+shift+t",
    "mac": "cmd+shift+t",
    "command": "errpilot.summarizeTerminal"
  },
  {
    "key": "ctrl+shift+p",
    "mac": "cmd+shift+p",
    "command": "errpilot.providersDoctor"
  }
]
```

### Adding Keyboard Shortcuts

1. **Open Keyboard Shortcuts**
   - Menu: File → Preferences → Keyboard Shortcuts
   - Command: `Preferences: Open Keyboard Shortcuts`

2. **Search for "ErrPilot"**

3. **Add a keybinding** by clicking the `+` icon

4. **Press your desired shortcut**

---

## Context Menu Integration

### Editor Context Menu

Right-click in the editor to access:

- **ErrPilot: Analyze Selection** — When text is selected
- **ErrPilot: Fix with ErrPilot** — When text is selected

### Command Palette

All commands are available in the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`).

Type "ErrPilot" to filter to extension commands.

---

## CodeLens Integration

CodeLens provides inline actions on error lines:

- **ErrPilot: Analyze** — Analyze the error
- **ErrPilot: Fix** — Generate a fix

**Enable/Disable:**

```json
{
  "errpilot.codeLensEnabled": true
}
```

---

## Hover Integration

Hover over error lines to see:

- **Analyze with ErrPilot** — Link to analyze
- **Fix with ErrPilot** — Link to fix

**Enable/Disable:**

```json
{
  "errpilot.hoverEnabled": true
}
```

---

## Command Availability

Commands are available when:

- **Editor has focus** — Analysis and fix commands
- **Terminal has output** — Terminal summary commands
- **Workspace is open** — Project and PWD fix commands
- **Provider is configured** — All analysis commands

---

## Tips

### Quick Access

1. **Pin the ErrPilot panel** — Keep it open for quick access
2. **Use the status bar** — Click for instant panel access
3. **Add keyboard shortcuts** — Speed up common actions

### Efficient Workflow

1. **Auto terminal summaries** — Enable for passive error detection
2. **Live Fix for CI** — Watch build logs during development
3. **Signature cache** — Re-analyze recurring errors quickly

### Provider Management

1. **Run Providers Doctor** — When issues arise
2. **Quickstart for testing** — Verify new provider setup
3. **Switch providers per-analysis** — Use command palette for overrides

---

## Troubleshooting

### Command Not Found

1. **Check extension is enabled** — Look for ErrPilot icon
2. **Reload the window** — "Developer: Reload Window"
3. **Reinstall the extension** — Uninstall and reinstall

### Command Not Working

1. **Check provider is configured** — Run Providers Doctor
2. **Check workspace trust** — Required for applying patches
3. **View output panel** — View → Output → ErrPilot

---

## Next Steps

- [Configuration Guide](configuration.md) — All available settings
- [Features Guide](features.md) — Detailed feature documentation
- [Provider Setup](../../../docs/guides/provider-setup.md) — Configure AI providers

---

<div align="center">

**Commands mastered?** [Explore advanced features](features.md) 🚀

</div>
