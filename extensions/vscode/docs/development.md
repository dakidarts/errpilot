# Developing the ErrPilot VS Code Extension

**Build, debug, and contribute to the ErrPilot VS Code extension.**

---

## Table of Contents

- [Prerequisites](#prerequisites)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Building](#building)
- [Debugging](#debugging)
- [Testing](#testing)
- [Packaging](#packaging)
- [Publishing](#publishing)
- [Contributing](#contributing)

---

## Prerequisites

### Required Software

- **Node.js** 18.0.0 or higher
- **npm** (comes with Node.js)
- **VS Code** 1.90.0 or higher
- **Git** for version control

### Recommended Extensions

- **ESLint** — Code linting
- **Prettier** — Code formatting
- **TypeScript** — Type checking

---

## Project Structure

```
extensions/vscode/
├── src/
│   └── extension.ts      # Main extension entry point
├── webview/              # React webview UI components
├── media/
│   └── img/              # Icons and images
├── prompts/              # Prompt templates
├── esbuild.mjs           # Build configuration
├── package.json          # Extension manifest
├── tsconfig.json         # TypeScript configuration
└── docs/                 # Documentation
```

### Key Files

**`src/extension.ts`**
- Main extension logic
- Command registrations
- Webview providers
- Status bar management
- Terminal integration

**`webview/`**
- React-based UI components
- Panel and sidebar views
- Settings and providers panels

**`package.json`**
- Extension metadata
- Command contributions
- Configuration schema
- Activation events

**`esbuild.mjs`**
- Build bundling configuration
- Extension and webview builds

---

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/dakidarts/errpilot.git
cd errpilot/extensions/vscode
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Open in VS Code

```bash
code .
```

Or open the repo root and navigate to the extension folder.

### 4. Build the Extension

```bash
npm run build
```

### 5. Run the Extension

1. Open the Run and Debug panel (`Ctrl+Shift+D` or `Cmd+Shift+D`)
2. Select "Extension" debug target
3. Press F5 or click the green play button
4. A new VS Code window opens with the extension loaded

---

## Building

### Development Build

```bash
npm run build
```

Outputs to `dist/extension.cjs`.

### Watch Mode

```bash
npm run watch
```

Rebuilds on file changes.

### Production Build

```bash
npm run vscode:prepublish
```

Runs before publishing to the marketplace.

### Build Output

```
dist/
└── extension.cjs    # Bundled extension
```

---

## Debugging

### Launch Configuration

The extension includes a launch configuration in `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Extension",
      "type": "extensionHost",
      "request": "launch",
      "args": [
        "--extensionDevelopmentPath=${workspaceFolder}/extensions/vscode"
      ]
    }
  ]
}
```

### Debug Workflow

1. **Set breakpoints** in `src/extension.ts`
2. **Start debugging** (F5)
3. **Interact with the extension** in the new window
4. **View debug output** in the Debug Console

### Output Channels

**Extension Output:**
- View → Output → ErrPilot
- Shows debug logs and errors

**Debug Console:**
- View → Debug Console
- Shows console.log output

### Enable Debug Mode

In the Extension Development Host:

```json
{
  "errpilot.debug": true
}
```

---

## Testing

### Manual Testing

1. **Run the extension** in debug mode
2. **Test each command** from the Command Palette
3. **Verify UI components** in sidebars
4. **Check status bar** behavior

### Test Checklist

- [ ] Analyze Selection
- [ ] Analyze File
- [ ] Analyze Log File
- [ ] Fix with ErrPilot
- [ ] Fix Project
- [ ] Fix PWD
- [ ] Live Fix
- [ ] Summarize Terminal
- [ ] Providers Doctor
- [ ] Quickstart
- [ ] Settings Panel
- [ ] Providers Panel
- [ ] Diagnostics Panel
- [ ] Prompt Templates Panel

### Provider Testing

Test with different providers:

```bash
# Local
errpilot config set provider ollama

# Cloud
errpilot config set provider openai
```

---

## Packaging

### Install vsce

```bash
npm install -g @vscode/vsce
```

### Package Extension

```bash
vsce package
```

Outputs `errpilot-<version>.vsix`.

### Package Options

```bash
# Specific version
vsce package --out errpilot-0.1.0.vsix

# With changelog
vsce package --githubBranch main
```

---

## Publishing

### Prerequisites

1. **VS Code Marketplace Publisher**
   - Create at [marketplace.visualstudio.com](https://marketplace.visualstudio.com/manage)
   - Note your publisher name (e.g., `dakidarts`)

2. **Personal Access Token**
   - Create at [Azure DevOps](https://dev.azure.com)
   - Scope: Marketplace (Manage)

### Login

```bash
vsce login <publisher-name>
```

### Publish

```bash
vsce publish
```

### Publish Specific Version

```bash
vsce publish --packagePath errpilot-0.1.0.vsix
```

### Version Bumping

Update version in `package.json`:

```json
{
  "version": "0.1.1"
}
```

Then:

```bash
vsce publish
```

---

## Contributing

### Code Style

- **TypeScript** — Strict typing
- **ESLint** — Code linting
- **Prettier** — Consistent formatting

### Commit Messages

Follow conventional commits:

```
feat: Add Live Fix mode
fix: Fix terminal capture bug
docs: Update README
chore: Update dependencies
```

### Pull Requests

1. **Fork the repository**
2. **Create a branch**
   ```bash
   git checkout -b feature/my-feature
   ```
3. **Make changes**
4. **Test thoroughly**
5. **Commit changes**
   ```bash
   git commit -m "feat: Add my feature"
   ```
6. **Push and create PR**
   ```bash
   git push origin feature/my-feature
   ```

### Code Review

- Review by maintainers
- Address feedback
- Squash commits if needed
- Merge after approval

---

## Architecture

### Extension Activation

The extension activates on:

- VS Code startup (`onStartupFinished`)
- View activation (`onView:errpilot.*`)
- Command activation (`onCommand:errpilot.*`)

### Core Components

**Extension Entry Point (`src/extension.ts`)**
- Command registrations
- Status bar management
- Terminal capture
- Diagnostics integration

**Webview Providers**
- `ErrPilotSidebarProvider` — Main sidebar
- `ErrPilotSettingsProvider` — Settings panel
- `ErrPilotProvidersProvider` — Providers panel
- `ErrPilotDiagnosticsProvider` — Diagnostics panel
- `ErrPilotPromptsProvider` — Prompt templates

**Webview Panel**
- `ErrPilotPanel` — Main analysis panel
- React-based UI in `webview/`

**Integration Points**
- CodeLens provider
- Hover provider
- Diagnostic collection
- Terminal data listener

---

## Key APIs

### VS Code APIs Used

- `vscode.window` — UI components
- `vscode.workspace` — Workspace access
- `vscode.languages` — Language features
- `vscode.commands` — Command registration
- `vscode.env` — Environment info

### ErrPilot Core APIs

Imported from `packages/cli-node`:

- `analyzeErrorDetailed` — Error analysis
- `analyzeFixDetailed` — Fix generation
- `resolveProviderConfig` — Provider resolution
- `getProviderMetrics` — Provider stats
- `queryProvider` — Provider queries

---

## Common Tasks

### Add a New Command

1. **Add to `package.json`**

```json
{
  "contributes": {
    "commands": [
      {
        "command": "errpilot.myCommand",
        "title": "ErrPilot: My Command"
      }
    ]
  }
}
```

2. **Register in `extension.ts`**

```typescript
context.subscriptions.push(
  vscode.commands.registerCommand('errpilot.myCommand', async () => {
    // Command logic
  })
);
```

---

### Add a New Setting

1. **Add to `package.json`**

```json
{
  "contributes": {
    "configuration": {
      "properties": {
        "errpilot.mySetting": {
          "type": "boolean",
          "default": true,
          "description": "My new setting"
        }
      }
    }
  }
}
```

2. **Use in code**

```typescript
const cfg = vscode.workspace.getConfiguration('errpilot');
const value = cfg.get<boolean>('mySetting', true);
```

---

### Add a New View

1. **Add to `package.json`**

```json
{
  "contributes": {
    "views": {
      "errpilot": [
        {
          "id": "errpilot.myView",
          "name": "My View",
          "type": "webview"
        }
      ]
    }
  }
}
```

2. **Create provider class**

```typescript
class ErrPilotMyViewProvider implements vscode.WebviewViewProvider {
  resolveWebviewView(webviewView: vscode.WebviewView) {
    // View logic
  }
}
```

3. **Register in `activate()`**

```typescript
context.subscriptions.push(
  vscode.window.registerWebviewViewProvider(
    'errpilot.myView',
    new ErrPilotMyViewProvider(context)
  )
);
```

---

## Troubleshooting

### Build Errors

```bash
# Clean and rebuild
rm -rf dist/
npm install
npm run build
```

### Extension Not Loading

1. **Check activation events** in `package.json`
2. **Check for errors** in Output → ErrPilot
3. **Reload the window** — "Developer: Reload Window"

### Debugging Issues

1. **Check launch configuration**
2. **Enable debug mode** in settings
3. **Check Output panel** for errors

### Webview Not Rendering

1. **Check webview build** — Run `npm run build`
2. **Check webview HTML** — Ensure paths are correct
3. **Check console** — View → Toggle Developer Tools

---

## Resources

### Documentation

- [VS Code Extension API](https://code.visualstudio.com/api)
- [Extension Guides](https://code.visualstudio.com/api/get-started/your-first-extension)
- [Webview Guide](https://code.visualstudio.com/api/extension-guides/webview)

### Tools

- [vsce](https://github.com/microsoft/vsce) — Packaging tool
- [Extension Marketplace](https://marketplace.visualstudio.com/vscode)

### Community

- [VS Code Extensions Discord](https://aka.ms/vscode-extensions)
- [Stack Overflow - vscode-extensions](https://stackoverflow.com/questions/tagged/vscode-extensions)

---

## Next Steps

- [Commands Reference](commands.md) — All available commands
- [Features Guide](features.md) — Extension features
- [Contributing Guide](../../../CONTRIBUTING.md) — General contribution guidelines

---

<div align="center">

**Ready to contribute?** [Submit a PR](../../../CONTRIBUTING.md) 🚀

</div>
