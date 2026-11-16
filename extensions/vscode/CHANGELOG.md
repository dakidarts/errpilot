# ErrPilot Changelog

## v1.0.0 (2026-11-16)

### UI/UX — SIGNAL PANEL redesign
- **New design system**: diagnostic instrument aesthetic — sharp corners, hairline borders, PCB-style corner registration marks, flat LEDs, monospace-first typography in the user's editor font
- **Zero gradients**: all 33 gradient usages replaced with SVG dot-grid/hatch textures, offset shadows, and solid fills
- **Instrument strip header**: mono wordmark, SYS status block with flat LED, segmented theme switch
- **Numbered nav tabs** (01–07), amber signal accent, dashed technical focus rings
- **Segmented LED progress bar** replaces smooth fill; LED scanline loaders replace gradient shimmer
- **Instrument readout** for results: line-numbered gutters, section-header detection, full diff syntax coloring (+/-/@@/file lines)
- **Narrow sidebar layout**: horizontal nav, no overflow at 320px
- **Command palette icons** on 16 core commands
- **Boot error state**: unmissable amber treatment
- `prefers-reduced-motion` support, staggered card entrances

### Packaging
- **Manifest version** now matches this changelog (1.0.0) and declares the MIT license
- **Prompt templates** ship inside the VSIX and are loaded from the extension folder at activation
- **Bundled CLI import** updated to the published `errpilot` package name

### Security
- **Patch path containment**: LLM-generated diffs can no longer read or write
  files outside the workspace via `../` paths, absolute paths, or symlinks.
  Validation, previews, and apply all resolve through the workspace guard.
- **API keys moved to VS Code SecretStorage** (OS keychain), scoped per
  provider so switching providers cannot send one vendor's key to another.
  Legacy `errpilot.apiKey` settings are migrated on activation and removed; new
  `ErrPilot: Set API Key` / `Clear API Key` commands and the settings view
  write secrets through SecretStorage instead of `settings.json`.

### Fixes & hardening
- **Update checker dead**: extension id was hardcoded `errpilot.vscode` instead of `dakidarts.errpilot-vscode` — update checks, marketplace queries, and install actions silently no-oped; `updateCheckIntervalHours` setting now honored
- **Analysis cwd race**: all 13 engine call sites serialize through a promise lock — `process.chdir` is global extension-host state and concurrent analyses scoped context to the wrong workspace
- **Webview message hardening**: settings updates allowlisted (secrets and telemetry knobs excluded), `link:open` restricted to http/https, `applyDiff` payloads type-validated
- **Typecheck pipeline green** (164 → 0 errors); `@errpilot/cli-node` .d.ts shim rewritten to match real APIs
- **Keybindings**: no longer hijack `cmd+shift+e/f/h/t` defaults
- **Dead code removed**: duplicate webview provider classes, committed build artifacts (vsix, unpacked dirs)
- **Activation cost**: dropped `onStartupFinished` — no more document scanning on every VS Code session
- **Webview version** now sourced from the extension manifest instead of a hardcoded string
- **Icon** resized to marketplace spec (128px, 355KB → 16.7KB)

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
