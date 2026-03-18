# ErrPilot VS Code Extension

This is the VS Code extension for ErrPilot. It provides in-editor analysis and fix previews.

## Development

1. Open the repo root in VS Code.
2. Open the Run and Debug panel.
3. Launch the "Extension" debug target (configure if needed).
4. Run commands from the Command Palette:
   - ErrPilot: Open Panel
   - ErrPilot: Analyze Selection
   - ErrPilot: Analyze File
   - ErrPilot: Analyze Log File
   - ErrPilot: Providers Doctor
   - ErrPilot: Quickstart
   - ErrPilot: Fix with ErrPilot

## Notes

- The extension bundles ErrPilot core logic, so no CLI install is required.
- Prompt templates are synced from the repo `prompts/` folder during build.
