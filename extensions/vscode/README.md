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

- The extension currently shells out to the local ErrPilot CLI in `packages/cli-node/bin/errpilot.js`.
- Make sure the repo is opened as a workspace so the CLI is found.
