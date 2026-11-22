# Installing the ErrPilot VS Code Extension

**Get up and running in minutes.**

---

## Prerequisites

- **VS Code** 1.90.0 or higher
- **Node.js** 18.0.0 or higher (for building from source)
- Optional: **Ollama** for local AI inference

---

## Installation Methods

### Method 1: VS Code Marketplace (Recommended)

1. **Open VS Code**

2. **Open Extensions** 
   - Keyboard: `Ctrl+Shift+X` (Windows/Linux) or `Cmd+Shift+X` (macOS)
   - Menu: View → Extensions

3. **Search for "ErrPilot"**

4. **Click Install**

5. **Reload VS Code** if prompted

---

### Method 2: Install from VSIX

If you have a `.vsix` file:

1. **Open the Command Palette**
   - Keyboard: `Ctrl+Shift+P` (Windows/Linux) or `Cmd+Shift+P` (macOS)

2. **Run: Extensions: Install from VSIX**

3. **Select the `.vsix` file**

4. **Reload VS Code** when prompted

---

### Method 3: Build from Source (Development)

For developing or testing the extension:

1. **Clone the repository**

   ```bash
   git clone https://github.com/dakidarts/errpilot.git
   cd errpilot/extensions/vscode
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Build the extension**

   ```bash
   npm run build
   ```

4. **Run the extension**
   
   - Open the repo root in VS Code
   - Open the Run and Debug panel (`Ctrl+Shift+D` or `Cmd+Shift+D`)
   - Launch the "Extension" debug target
   - A new VS Code window will open with the extension loaded

5. **(Optional) Package as VSIX**

   ```bash
   npm install -g @vscode/vsce
   vsce package
   ```

---

## Verify Installation

ErrPilot runs only in a trusted workspace. VS Code disables it in Restricted Mode because it reads project files and works with code fixes. Review the folder, then use VS Code's trust banner or Workspace Trust controls to trust it before verifying the installation.

After opening a trusted workspace, verify the extension is active:

1. **Check the Activity Bar** — The ErrPilot icon should appear
2. **Open the Command Palette** — Type "ErrPilot" to see commands
3. **Check the Status Bar** — "ErrPilot" should appear on the left

---

## First-Time Setup

### Step 1: Open the Extension

Click the ErrPilot icon in the activity bar, or run:

```
ErrPilot: Open Panel
```

### Step 2: Configure Your Provider

1. **Open the Command Palette**

2. **Run: ErrPilot: Providers**

3. **Select your provider** from the list

4. **Configure API keys** if required

Or use VS Code settings:

```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b"
}
```

### Step 3: Test the Extension

1. **Open a file with an error** (or create one)

2. **Select the error text**

3. **Run: ErrPilot: Analyze Selection**

4. **View the analysis** in the ErrPilot panel

---

## Quickstart Tutorial

The extension includes a built-in tutorial:

1. **Open the Command Palette**

2. **Run: ErrPilot: Quickstart**

3. **Follow the tutorial** — It will:
   - Run a self-diagnostic
   - Generate a sample error
   - Show the full analysis flow

---

## Provider Setup

### Local Provider (Ollama)

1. **Install Ollama** from [ollama.ai](https://ollama.ai)

2. **Pull a model**

   ```bash
   ollama pull qwen3.5:4b
   ```

3. **Configure in VS Code**

   ```json
   {
     "errpilot.provider": "ollama",
     "errpilot.ollamaHost": "http://localhost:11434",
     "errpilot.ollamaModel": "qwen3.5:4b"
   }
   ```

### Cloud Provider (OpenAI)

1. **Get an API key** from [platform.openai.com](https://platform.openai.com)

2. **Configure in VS Code**

   ```json
   {
     "errpilot.provider": "openai",
     "errpilot.openaiKey": "sk-your-key-here",
     "errpilot.openaiModel": "gpt-4.1-mini"
   }
   ```

### Cloud Provider (Anthropic)

1. **Get an API key** from [console.anthropic.com](https://console.anthropic.com)

2. **Configure in VS Code**

   ```json
   {
     "errpilot.provider": "anthropic",
     "errpilot.anthropicKey": "sk-ant-your-key-here",
     "errpilot.anthropicModel": "claude-sonnet-4-20250514"
   }
   ```

See [Provider Setup Guide](../../../docs/guides/provider-setup.md) for all providers.

---

## Update the Extension

### Automatic Updates

VS Code automatically updates extensions. To check for updates:

1. **Open Extensions** (`Ctrl+Shift+X` or `Cmd+Shift+X`)
2. **Find ErrPilot** in the list
3. **Click "Update"** if available

### Manual Update

1. **Uninstall the extension**

2. **Reinstall** from the Marketplace

---

## Uninstall

1. **Open Extensions** (`Ctrl+Shift+X` or `Cmd+Shift+X`)

2. **Find ErrPilot** in the list

3. **Click Uninstall**

4. **Reload VS Code** when prompted

---

## Troubleshooting

### Extension Not Appearing

1. **Check VS Code version** — Requires 1.90.0 or higher
2. **Reload VS Code** — Run "Developer: Reload Window"
3. **Check the Output panel** — View → Output → ErrPilot

### Provider Connection Failed

1. **Run: ErrPilot: Providers Doctor**
2. **Check your API keys** in settings
3. **Verify network connectivity** for cloud providers
4. **Check Ollama is running** for local provider

### No Response from Extension

1. **Check the Output panel** — View → Output → ErrPilot
2. **Enable debug mode** in settings:
   ```json
   {
     "errpilot.debug": true
   }
   ```
3. **Reload the window** — "Developer: Reload Window"

### Workspace Trust Required

ErrPilot is disabled while VS Code is in Restricted Mode. Trust the project folder with VS Code's Workspace Trust controls to enable the extension. ErrPilot also checks workspace trust before applying patches.

1. **Open Workspace Trust controls** from the Restricted Mode banner or Command Palette
2. **Review and trust the project folder**
3. **Reload the window** if VS Code requests it

---

## System Requirements

| Component | Requirement |
|-----------|-------------|
| **VS Code** | 1.90.0 or higher |
| **Node.js** | 18.0.0+ (for building) |
| **Memory** | 256MB+ for extension |
| **Ollama** | 4GB+ RAM recommended for local models |

---

## Next Steps

- [Configuration Guide](configuration.md) — Complete settings reference
- [Features Guide](features.md) — Explore all features
- [Commands Reference](commands.md) — All available commands
- [Provider Setup](../../../docs/guides/provider-setup.md) — Detailed provider configuration

---

<div align="center">

**Installed and configured?** [Explore the features](features.md) 🚀

</div>
