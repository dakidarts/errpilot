# ErrPilot VS Code Features

**Comprehensive guide to all extension features.**

---

## Table of Contents

- [Error Analysis](#error-analysis)
- [Fix Generation](#fix-generation)
- [Sidebar Panels](#sidebar-panels)
- [Editor Integration](#editor-integration)
- [Terminal Integration](#terminal-integration)
- [Live Fix Mode](#live-fix-mode)
- [Signature Cache](#signature-cache)
- [Prompt Templates](#prompt-templates)
- [Provider Management](#provider-management)
- [Status Bar](#status-bar)

---

## Error Analysis

### Analyze Selection

**Quickly analyze selected text or error messages.**

**How to use:**
1. Select an error message or code in the editor
2. Run `ErrPilot: Analyze Selection` from the Command Palette
3. View the analysis in the ErrPilot panel

**Features:**
- Plain-English explanations
- Root cause analysis
- Fix suggestions with code examples
- Related tips and best practices
- Provider and model metadata
- Token usage stats

**Best for:** Quick error analysis during coding

---

### Analyze File

**Scan an entire file for errors.**

**How to use:**
1. Open a file in the editor
2. Run `ErrPilot: Analyze File` from the Command Palette
3. Review the comprehensive analysis

**Features:**
- Full-file context awareness
- Multiple error detection
- Language-specific analysis
- Project-aware suggestions

**Best for:** Code review, debugging complex files

---

### Analyze Log File

**Analyze build logs, test output, or runtime errors.**

**How to use:**
1. Run `ErrPilot: Analyze Log File` from the Command Palette
2. Select a log file (`.log`, `.txt`, or any file)
3. View the structured analysis

**Features:**
- Error block extraction
- Multi-error analysis
- Log file context awareness
- Grouped root causes

**Best for:** CI/CD logs, build failures, test output

---

### Batch Log Summary

**Analyze multiple log files at once.**

**How to use:**
1. Run `ErrPilot: Batch Log Summary` from the Command Palette
2. Select multiple log files
3. View the grouped summary

**Features:**
- Root cause grouping
- Error count per category
- Top fixes summary
- Cross-log pattern detection

**Best for:** Multiple test runs, CI builds, recurring errors

---

## Fix Generation

### Fix with ErrPilot

**Generate fixes for errors with preview and apply.**

**How to use:**
1. Select an error message or problematic code
2. Run `ErrPilot: Fix with ErrPilot`
3. Review the diff preview
4. Click "Apply" to apply the patch

**Features:**
- Unified diff generation
- File-specific patch viewing
- One-click apply
- Patch validation
- Rollback support (via git)
- Safety score with adjustable thresholds (and quick reset)
- VS Code shows its Restricted Mode banner while ErrPilot is disabled in an untrusted workspace

**Best for:** Quick fixes during development

---

### Fix Project

**Analyze and fix the entire project.**

**How to use:**
1. Run `ErrPilot: Fix Project` from the Command Palette
2. Describe the goal or problem
3. Review project-wide suggestions

**Features:**
- Project context awareness
- Multi-file analysis
- Goal-oriented suggestions
- Security-focused options

**Best for:** Code review, refactoring, bug hunting

---

### Fix PWD

**Fix specific files or directories.**

**How to use:**
1. Run `ErrPilot: Fix PWD` from the Command Palette
2. Select files and/or directories
3. Choose auto-discover option
4. Describe the goal
5. Review targeted suggestions

**Features:**
- Targeted file selection
- Directory auto-discovery
- Context-aware fixes
- Custom goal specification

**Best for:** Focused fixes in specific code areas

---

## Sidebar Panels

### Main Panel (ErrPilot)

**Central hub for analysis results and recent runs.**

**Access:**
- Click the ErrPilot icon in the activity bar
- Run `ErrPilot: Open Panel`

**Features:**
- Analysis results viewer
- Recent runs history
- Terminal summaries
- Signature cache entries
- Quick action buttons

---

### Settings Panel

**Configure all extension settings.**

**Access:**
- Click the Settings view in the activity bar
- Run `ErrPilot: Settings`

**Features:**
- Provider configuration
- Cache settings
- UI preferences
- Terminal options
- Status bar customization
- Settings export/import
- Workspace profiles

---

### Providers Panel

**Manage and test AI providers.**

**Access:**
- Click the Providers view in the activity bar
- Run `ErrPilot: Providers Panel`

**Features:**
- Provider list with status
- Connectivity testing
- Model availability check
- API key management
- Performance metrics
- Quick setup guides

---

### Diagnostics Panel

**View editor diagnostics and errors.**

**Access:**
- Click the Diagnostics view in the activity bar
- Run `ErrPilot: Diagnostics`

**Features:**
- Error diagnostics
- Warning diagnostics
- File-specific issues
- Quick fix actions

---

### Prompt Templates Panel

**Browse and apply prompt templates.**

**Access:**
- Click the Prompt Templates view in the activity bar
- Run `ErrPilot: Prompt Templates`

**Features:**
- Template browser
- Framework-specific templates
- Template preview
- One-click apply
- Custom template creation

---

## Editor Integration

### CodeLens

**Inline actions on error lines.**

**Features:**
- "ErrPilot: Analyze" link on error lines
- "ErrPilot: Fix" link on error lines
- Click to run analysis directly

**Enable/Disable:**
```json
{
  "errpilot.codeLensEnabled": true
}
```

---

### Hover Hints

**Quick actions from hover tooltips.**

**Features:**
- Hover over error lines
- Click "Analyze with ErrPilot"
- Click "Fix with ErrPilot"

**Enable/Disable:**
```json
{
  "errpilot.hoverEnabled": true
}
```

---

### Diagnostics Integration

**VS Code Problems panel integration.**

**Features:**
- Error line detection
- Warning line detection
- Quick fix suggestions
- Navigate to errors

---

## Terminal Integration

### Terminal Capture

**Automatically capture terminal output.**

**Features:**
- Integrated terminal monitoring
- Configurable buffer size
- Error pattern detection
- Auto-summary triggers

**Settings:**
- `errpilot.terminalCapture` — Enable capture
- `errpilot.terminalCaptureMaxChars` — Buffer size

---

### Auto Terminal Summaries

**Automatically summarize terminal errors.**

**How it works:**
1. Run commands in the terminal
2. Error pattern detected in output
3. Cooldown period expires
4. Auto-summary generated
5. Notification shown (optional)

**Settings:**
- `errpilot.terminalAutoSummary` — Enable auto summaries
- `errpilot.terminalAutoCooldownMs` — Cooldown between summaries
- `errpilot.terminalAutoNotify` — Show notification

**UX Note:** The Terminal Summary card shows a “Last summary” timestamp after each run.

**Detected Patterns:**
- `Exception`, `Error`, `Traceback`
- `TypeError`, `ReferenceError`
- `panic:`, `Segmentation fault`
- `NullPointerException`, `IndexError`
- `EADDRINUSE`, `ECONNREFUSED`

---

### Manual Terminal Summary

**Summarize terminal output on demand.**

**How to use:**
1. Run `ErrPilot: Summarize Terminal` from the Command Palette
2. View the summary in the ErrPilot panel

**Best for:** Manual review of terminal output

---

## Live Fix Mode

**Watch log files and get real-time fix updates.**

**How to use:**
1. Run `ErrPilot: Live Fix (Watch Log)` from the Command Palette
2. Select a log file to watch
3. Choose auto-apply preference:
   - **No (Recommended)** — Manual review
   - **Yes (tiny fixes only)** — Auto-apply safe changes

**Features:**
- File system watching
- Automatic refresh on changes
- Safe auto-apply for tiny fixes
- Real-time status updates
- Live Fix ON pill in the sidebar header
- Debounced updates

**Settings:**
- `errpilot.liveFixMaxLines` — Max lines for auto-apply

**Best for:**
- Watching CI/CD logs
- Test-driven development
- Iterative debugging

**Stop Live Fix:**
- Run `ErrPilot: Stop Live Fix`

---

## Signature Cache

**Fast re-analysis of recurring errors.**

**How it works:**
1. Analyze an error
2. Signature is cached with the fix
3. Next time the same error occurs, use the cached fix
4. Fast preview and apply

**Features:**
- Signature-based deduplication
- Diff cache for fast previews
- Persistent storage (optional)
- Recent runs history
- Cache management

**Settings:**
- `errpilot.signatureCachePersist` — Persist to disk
- `errpilot.signatureCacheMax` — Max cached diffs
- `errpilot.signatureHistoryMax` — Max history entries

**Cache Operations:**
- **Re-run Analyze** — Re-analyze the error
- **Re-run Fix** — Re-generate the fix
- **Preview** — View the cached diff
- **Apply** — Apply the cached fix
- **Clear Cache** — Remove from cache

**Best for:** Recurring errors, CI/CD patterns

---

## Prompt Templates

**Framework-specific prompt templates.**

**How to use:**
1. Open the Prompt Templates panel
2. Browse available templates
3. Preview a template
4. Apply to analysis

**Features:**
- Framework-specific templates (Django, React, Express, etc.)
- Template preview
- One-click apply
- Custom template creation
- Workspace templates

**Template Structure:**
- Framework name
- Common error patterns
- Fix heuristics
- Gotchas and conventions

**Create Template:**
1. Open Prompt Templates panel
2. Click "Create Template"
3. Enter template name and content
4. Save to workspace or global

**Create from Selection:**
1. Select text in editor
2. Run "Create Prompt Template from Selection"
3. Template created with selected content

**Best for:** Framework-specific error patterns

---

## Provider Management

### Provider Selection

**Switch between AI providers easily.**

**Supported Providers:**
- **Local:** Ollama, LM Studio
- **Cloud:** OpenAI, Anthropic, Google, Mistral, DeepSeek, xAI, and more
- **OpenAI-Compatible:** Custom endpoints

**How to switch:**
1. Open Providers panel
2. Select a provider
3. Configure API key if needed
4. Set model

---

### Providers Doctor

**Test provider connectivity and models.**

**How to use:**
1. Run `ErrPilot: Providers Doctor` from the Command Palette
2. View connectivity results

**Checks:**
- Provider connectivity
- Model availability
- API authentication
- Response latency

**Best for:** Troubleshooting provider issues

---

### Provider Metrics

**View provider performance metrics.**

**Features:**
- Request counts + success rate
- Response time averages and last latency
- Sparkline trend of recent requests
- “Last updated” time and sample count

**Access:** Providers panel

---

## Status Bar

**Real-time feedback and quick access.**

**Features:**
- **ErrPilot** — Click to open panel
- **Animated status** — Shows current activity
- **Patch status** — Progress while applying a pending patch
- **Update dots** — Visual feedback for updates

**Animations:**
- **Work status** — Rotating messages during analysis
- **Apply status** — Rotating messages during patch apply
- **Update dots** — Pulse and fade effects

**Settings:**
- `errpilot.statusAnimationMs` — Animation interval
- `errpilot.statusAnimationEnabled` — Enable animations
- `errpilot.updateDotFadeMs` — Dot fade duration
- `errpilot.updateDotPulseEnabled` — Enable pulse
- `errpilot.updateDotColors` — Custom colors

**Status Messages:**
- **Analyzing...** — Error analysis in progress
- **Generating fix...** — Fix generation in progress
- **Applying patch...** — Patch application in progress
- **Summarizing...** — Terminal summary in progress
- **Done** — Operation completed
- **Failed** — Operation failed

---

## Workspace Trust

**Trusted workspaces are required.** VS Code disables ErrPilot in Restricted Mode because the extension reads project files and works with code fixes. Trust the folder before using ErrPilot.

**How it works:**
1. Review the project folder and trust it in VS Code
2. ErrPilot enables its commands and views in the trusted workspace
3. ErrPilot checks trust before applying patches
4. If VS Code requests a reload after trust changes, reload the window before continuing

**Features:**
- Secure by default
- Pending patch queue
- Auto-apply after trust
- Clear trust status

---

## Tips

### Efficient Workflow

1. **Enable auto terminal summaries** — Passive error detection
2. **Use signature cache** — Fast recurring error fixes
3. **Live Fix for CI** — Watch build logs in real-time
4. **CodeLens for quick access** — One-click analysis

### Provider Management

1. **Local for development** — Ollama for quick iterations
2. **Cloud for complex issues** — OpenAI/Claude for better analysis
3. **Run Providers Doctor** — When issues arise

### Template Usage

1. **Use framework templates** — Better accuracy
2. **Create custom templates** — Team-specific patterns
3. **Share templates** — Via workspace templates

---

## Troubleshooting

### Analysis Not Working

1. **Check provider is configured** — Run Providers Doctor
2. **Check API keys** — Ensure they're valid
3. **Check network** — For cloud providers

### Fix Not Applying

1. **Check workspace trust** — Required for file modifications
2. **Check file permissions** — Ensure write access
3. **Check diff validity** — Ensure patch applies cleanly

### Terminal Summary Not Working

1. **Check terminal capture is enabled**
2. **Check cooldown period** — Wait or reduce cooldown
3. **Check error pattern** — Ensure it matches detected patterns

---

## Next Steps

- [Commands Reference](commands.md) — All available commands
- [Configuration Guide](configuration.md) — All settings
- [Development Guide](development.md) — Build and develop

---

<div align="center">

**Features explored?** [Learn to develop the extension](development.md) 🚀

</div>
