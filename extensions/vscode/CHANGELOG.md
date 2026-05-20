# ErrPilot Changelog

## v0.1.0 (2026-05-20)

### Features
- **Empty State CTAs**: Added actionable buttons to empty states (Analyze File, Fix File, Start Pilot, etc.)
- **Theme Toggle**: Added auto/dark/light theme toggle in webview header with radio group accessibility
- **Version Badge**: Added version badge (v0.1.0) in header for transparency
- **Retry Logic**: Added exponential backoff retry with jitter for AI provider requests
- **Offline Mode**: Added offline mode detection after 5 consecutive failures with animated banner UI
- **Timeout Handling**: Added 2-minute timeout for analysis operations with clear error messages
- **Cancellation**: Added user-cancelable operations via CancellationTokenSource
- **Incident Badge**: Added incident count status bar item with error badge for pending incidents
- **Settings UI**: Added order property to all 70+ settings for proper grouping in VS Code Settings UI
- **Markdown Descriptions**: Converted all description fields to markdownDescription with code formatting
- **Rollback System**: Added persistent rollback history with file snapshots before patch apply
- **Inline Diff Preview**: Enhanced diff preview with file count and multi-file support
- **Command Quick-Pick**: Added categorized workflow commands (analyze, fix, runtime, tools)
- **Collapsible Sections**: Added CollapsibleSection component with expand/collapse functionality
- **Export Reports**: Added incident report export in markdown and CSV formats

### Bug Fixes
- **Fragile Imports**: Replaced all 29 relative imports with `@errpilot/cli-node/*` package imports
- **Excessive Scanning**: Added global debounce (150ms cooldown) to syntax scanner

### Architecture
- **Modular Extraction**: Extracted webview providers, status bar, and command quick-pick into modules
- **Workspace Packages**: Added proper `exports` field to `@errpilot/cli-node` package
- **Dependency Injection**: Created WebviewProviderDeps interface for clean module boundaries

### Accessibility
- **WCAG 2.2 AA**: Updated color tokens to WCAG 2.2 AA compliant values
- **Screen Reader**: Added screen reader announcements for busy status, progress, and toast messages
- **ARIA Labels**: Added proper ARIA roles and labels throughout the webview
