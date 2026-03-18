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

- The extension shells out to the ErrPilot CLI.
- If a workspace is open, it will prefer `packages/cli-node/bin/errpilot.js`.
- If no workspace is open, it will use `errpilot` from your `PATH`, or the configured `errpilot.cliPath`.
