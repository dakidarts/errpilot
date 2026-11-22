# Getting Started with ErrPilot

**Your Self-healing runtime incident responder.**

This guide will help you install ErrPilot and start analyzing errors in minutes.

---

## Prerequisites

- **Node.js** 22.0.0 or higher (Node CLI)
- **Python** 3.10+ (Python CLI)
- **npm** (comes with Node.js)
- Optional: **Ollama** for local AI inference
- Optional: **VS Code** 1.90.0+ (for the VS Code extension)

---

## Installation

### Install via npm (Node CLI)

```bash
npm install -g errpilot
```

### Install via pip (Python CLI)

```bash
pip install errpilot
```

### Install VS Code Extension

For in-editor analysis:

1. **Open VS Code Extensions** (`Ctrl+Shift+X` or `Cmd+Shift+X`)
2. **Search for "ErrPilot"**
3. **Click Install**

Or install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=dakidarts.errpilot-vscode).

See [VS Code Installation Guide](../extensions/vscode/docs/installation.md) for details.

### Verify Installation

```bash
errpilot --version
```

You should see the version number printed.

---

## Quick Setup

### Option 1: Local with Ollama (Recommended for Privacy)

1. **Install Ollama** from [ollama.ai](https://ollama.ai)

2. **Pull a model** (e.g., Qwen3.5):
   ```bash
   ollama pull qwen3.5:4b
   ```

3. **Configure ErrPilot**:
   ```bash
   errpilot config set provider ollama
   errpilot config set ollamaHost http://localhost:11434
   errpilot config set ollamaModel qwen3.5:4b
   ```

### Option 2: Cloud Provider (OpenAI)

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-your-key-here
errpilot config set openaiModel gpt-4.1-mini
```

### Option 3: Cloud Provider (Anthropic)

```bash
errpilot config set provider anthropic
errpilot config set anthropicKey sk-your-key-here
errpilot config set anthropicModel claude-sonnet-4-20250514
```

See [Provider Setup](guides/provider-setup.md) for all supported providers.

---

## Quickstart (One Command)

```bash
errpilot --quickstart
```

Runs a self-diagnostic, generates a sample error, and shows the full analysis flow.

---

## Your First Error Analysis

### Method 1: Pipe an Error

```bash
python app.py 2>&1 | errpilot
```

### Method 2: Pass Error as Argument

```bash
errpilot "TypeError: unsupported operand type(s) for +: 'int' and 'str'"
```

### Method 3: Run a Command Directly

```bash
errpilot run npm test
```

---

## Example Output

```
──────────────────────────────────────────────────────────
  🚀 ErrPilot Analysis
──────────────────────────────────────────────────────────

❌ Error Detected: TypeError

🧠 What it means:
You're trying to add a string and an integer together,
which Python doesn't allow.

📍 Where:
line 42 in app.py

🔍 Root Cause:
Python requires explicit type conversion when combining
different types with the + operator.

💡 Fix:
Convert the integer to a string first:
  result = str(age) + " years old"

🔗 Related:
Use f-strings for cleaner formatting:
  result = f"{age} years old"

──────────────────────────────────────────────────────────
  Powered by ErrPilot
──────────────────────────────────────────────────────────
```

---

## Next Steps

### Fix Mode

Generate patches from error logs:

```bash
errpilot fix error.log
errpilot fix error.log --apply
errpilot fix error.log --apply --test npm test
```

See [Fix Mode Guide](guides/fix-mode.md) for details.

### CI Integration

Use ErrPilot in GitHub Actions:

```bash
errpilot --ci "TypeError: x is not a function"
errpilot run --ci npm test
```

See [CI Integration Guide](guides/ci-integration.md) for details.

### Batch Processing

Analyze multiple log files:

```bash
errpilot batch build.log test.log
errpilot batch build.log --summary-only
```

See [Batch Command](commands/batch.md) for details.

---

## Configuration Quick Reference

```bash
# Set provider
errpilot config set provider ollama

# Set model
errpilot config set ollamaModel qwen3.5:4b

# View all config
errpilot config list

# Reset to defaults
errpilot config reset
```

See [Configuration Guide](configuration.md) for complete reference.

---

## VS Code Extension

For an integrated development experience, use the ErrPilot VS Code extension:

### Features

- 🧠 **In-editor analysis** — Analyze errors without leaving VS Code
- 💡 **Fix previews** — See suggested fixes with unified diff previews
- 📊 **Sidebar panels** — Dedicated views for settings, providers, and diagnostics
- 🔍 **CodeLens integration** — Quick actions on error lines
- 📝 **Terminal summaries** — Auto-summarize terminal output when errors occur
- 🔄 **Live Fix mode** — Watch log files and refresh fixes automatically

### Quick Start

1. **Install** from VS Code Extensions (`Ctrl+Shift+X` or `Cmd+Shift+X`)
2. **Configure provider** in settings or via Command Palette
3. **Analyze errors** — Select text and run `ErrPilot: Analyze Selection`

### Common Commands

| Command | Description |
|---------|-------------|
| `ErrPilot: Open Panel` | Open the main analysis panel |
| `ErrPilot: Analyze Selection` | Analyze selected text |
| `ErrPilot: Fix with ErrPilot` | Generate fixes for selected text |
| `ErrPilot: Summarize Terminal` | Summarize terminal output |
| `ErrPilot: Providers Doctor` | Test provider connectivity |

See [VS Code Documentation](../extensions/vscode/docs/index.md) for complete guides.

---

## Troubleshooting

### Ollama Not Found

Ensure Ollama is running:

```bash
ollama serve
```

### API Key Errors

Verify your API key is set:

```bash
errpilot config get openaiKey
```

### Model Not Available

Check available models:

```bash
errpilot providers doctor --all-models
```

---

## Useful Commands

| Command | Description |
|---------|-------------|
| `errpilot "error"` | Analyze an error |
| `errpilot run <cmd>` | Run and analyze |
| `errpilot fix <log>` | Generate fixes |
| `errpilot providers` | List providers |
| `errpilot providers doctor` | Check connectivity |
| `errpilot config list` | View config |
| `errpilot themes list` | List themes |
| `errpilot cache clear` | Clear cache |
| `errpilot diagnose` | Run diagnostics |

---

## Learn More

- [CLI Reference](cli-reference.md) — Full command options
- [Provider Setup](guides/provider-setup.md) — Detailed provider configuration
- [Fix Mode Guide](guides/fix-mode.md) — Complete fix workflows
- [CI Integration](guides/ci-integration.md) — GitHub Actions setup
- [VS Code Documentation](../extensions/vscode/docs/index.md) — Extension guides

---

<div align="center">

**Ready to fix errors faster?** [Explore the CLI Reference](cli-reference.md) 🚀

</div>
