# ErrPilot VS Code Extension

**Your self-healing runtime incident responder — in your editor.**

The ErrPilot VS Code extension brings AI-powered error analysis and fix generation directly into your development workflow. Get instant explanations, fix suggestions, and patch previews without leaving VS Code.

---

## 📖 Documentation

### Getting Started

| Guide | Description |
|-------|-------------|
| [Installation](installation.md) | Install and set up the extension |
| [Configuration](configuration.md) | Configure provider, model, and preferences |
| [Features](features.md) | Explore all extension features |

### Reference

| Guide | Description |
|-------|-------------|
| [Commands](commands.md) | Complete command reference |
| [Development](development.md) | Build and develop the extension |

---

## ✨ Key Features

- 🧠 **In-editor analysis** — Analyze errors without leaving VS Code
- 💡 **Fix previews** — See suggested fixes with unified diff previews
- 📊 **Sidebar panels** — Dedicated views for settings, providers, diagnostics, and prompts
- 🔍 **CodeLens integration** — Quick actions on error lines
- 🎯 **Hover hints** — Analyze or fix errors directly from hover tooltips
- 📝 **Terminal summaries** — Auto-summarize terminal output when errors occur
- 🔄 **Live Fix mode** — Watch log files and refresh fixes automatically
- 📈 **Provider performance** — Latency + success rate sparkline in Providers panel
- ✅ **Safety score** — Adjustable thresholds for safer patch review
- 🧩 **Prompt templates** — Use and create framework-specific prompt templates
- 🏷️ **Signature cache** — Fast re-analysis of recurring errors
- 🎨 **Theme support** — Match your editor aesthetic

---

## 🚀 Quick Start

### 1. Install the Extension

```bash
# From VS Code
# Open Extensions (Ctrl+Shift+X or Cmd+Shift+X)
# Search for "ErrPilot" and click Install
```

Or install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=dakidarts.errpilot-vscode).

### 2. Configure Your Provider

```bash
# Open the Command Palette (Ctrl+Shift+P or Cmd+Shift+P)
# Run: ErrPilot: Providers
# Select your provider and configure API keys
```

Or use VS Code settings:

```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b"
}
```

### 3. Analyze Your First Error

- **Select an error** in your editor and run `ErrPilot: Analyze Selection`
- **Click the ErrPilot icon** in the activity bar to open the sidebar
- **Use CodeLens** — Click "ErrPilot: Analyze" on error lines

---

## 📦 What's Included

### Activity Bar

The ErrPilot icon in the activity bar provides access to:

| View | Description |
|------|-------------|
| **ErrPilot** | Main analysis panel with results and recent runs |
| **Settings** | Configure all extension settings |
| **Providers** | Manage and test AI providers |
| **Diagnostics** | View editor diagnostics and errors |
| **Prompt Templates** | Browse and apply prompt templates |

### Status Bar

The status bar shows:

- **ErrPilot** — Click to open the main panel
- **Patch status** — Shows progress while ErrPilot applies a pending patch
- **Animated status** — Real-time feedback during analysis

### Command Palette

Access all ErrPilot commands via the Command Palette:

- `ErrPilot: Open Panel` — Open the main analysis panel
- `ErrPilot: Analyze Selection` — Analyze selected text
- `ErrPilot: Analyze File` — Analyze the entire file
- `ErrPilot: Analyze Log File` — Analyze a log file
- `ErrPilot: Fix with ErrPilot` — Generate fixes for selected text
- `ErrPilot: Live Fix (Watch Log)` — Watch a log file for changes
- `ErrPilot: Providers Doctor` — Test provider connectivity
- `ErrPilot: Quickstart` — Run the quickstart tutorial

See [Commands Reference](commands.md) for the complete list.

---

## 🔌 Provider Support

The extension supports all ErrPilot providers:

| Provider | Type | Setup |
|----------|------|-------|
| **Ollama** | Local | Configure host and model |
| **LM Studio** | Local | Configure host and model |
| **OpenAI** | Cloud | API key required |
| **Anthropic** | Cloud | API key required |
| **Google (Gemini)** | Cloud | API key required |
| **Mistral** | Cloud | API key required |
| **DeepSeek** | Cloud | API key required |
| **xAI (Grok)** | Cloud | API key required |
| **OpenAI-Compatible** | Cloud/Self-hosted | API key + base URL |

See [Provider Setup](../../../docs/guides/provider-setup.md) for detailed configuration.

---

## 🎯 Usage Examples

### Analyze an Error

1. Select the error message in your editor or terminal
2. Run `ErrPilot: Analyze Selection` from the Command Palette
3. View the analysis in the ErrPilot panel

### Generate a Fix

1. Select an error or problematic code
2. Run `ErrPilot: Fix with ErrPilot`
3. Review the diff preview
4. Click "Apply" to apply the patch

### Auto Terminal Summaries

When terminal output contains errors, ErrPilot can automatically summarize:

1. Run your command in the integrated terminal
2. Wait for the auto-summary notification
3. View the summary in the ErrPilot panel

### Live Fix Mode

Watch a log file and get real-time fix updates:

1. Run `ErrPilot: Live Fix (Watch Log)`
2. Select a log file to watch
3. Choose auto-apply preference
4. Fixes update automatically as the log changes

---

## ⚙️ Configuration

Configure the extension via VS Code settings:

```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b",
  "errpilot.cache": true,
  "errpilot.redact": true,
  "errpilot.theme": "neon",
  "errpilot.terminalAutoSummary": true,
  "errpilot.signatureCachePersist": true
}
```

See [Configuration Guide](configuration.md) for all available settings.

---

## 🔗 Related Documentation

- [CLI Documentation](../../../docs/index.md) — Command-line interface docs
- [Provider Setup](../../../docs/guides/provider-setup.md) — Detailed provider configuration
- [Getting Started](../../../docs/getting-started.md) — General ErrPilot guide

---

<div align="center">

**Ready to code smarter?** [Install the extension](installation.md) 🚀

</div>
