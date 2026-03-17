# Contributing to ErrPilot

Thanks for contributing! This guide covers the most common paths: providers, language plugins, and prompt templates.

## Getting Started

```bash
npm install
```

Run the CLI locally:

```bash
node packages/cli-node/bin/errpilot.js --help
```

## Add a Provider

1. **Provider preset**
   - Update `packages/cli-node/src/providers/presets.js` with a new preset.
   - Set `type`, `baseUrl`, env var key, and model config key.

2. **Provider implementation**
   - Add a new provider file in `packages/cli-node/src/providers/` if needed.
   - If it’s OpenAI‑compatible, reuse `openai-compatible.js` and only add a preset.

3. **Docs**
   - Update `docs/guides/provider-setup.md` and `README.md`.
   - Add the provider to `docs/index.md` and `docs/README.md`.

4. **Smoke test**
   - Run: `node packages/cli-node/bin/errpilot.js --dry-run "TypeError"`

## Add a Language Plugin

1. **Create plugin file**
   - Add `packages/cli-node/src/plugins/<language>.js`
   - Export `analyze(text)` that returns a string or `null`.

2. **Register plugin**
   - Update `packages/cli-node/src/plugins/index.js`.

3. **Docs**
   - Add the language to `docs/index.md` and `docs/README.md`.

## Prompt Template Registry

Framework templates live in `/prompts`.

- Add a concise `framework-name.md`
- Include error patterns, fix heuristics, and gotchas
- Keep it short and focused

## Pull Request Checklist

- Lint/format if needed
- CLI help still works
- Docs updated for new features
- Commit messages are short and clear
