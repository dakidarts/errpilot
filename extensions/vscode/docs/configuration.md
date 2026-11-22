# ErrPilot VS Code Configuration

**Complete reference for all extension settings.**

---

## Table of Contents

- [Quick Configuration](#quick-configuration)
- [Provider Settings](#provider-settings)
- [Cache Settings](#cache-settings)
- [Redaction Settings](#redaction-settings)
- [UI Settings](#ui-settings)
- [Terminal Settings](#terminal-settings)
- [Status Bar Settings](#status-bar-settings)
- [Fix Safety Settings](#fix-safety-settings)
- [Advanced Settings](#advanced-settings)
- [Settings JSON Example](#settings-json-example)

---

## Quick Configuration

### Via Settings UI

1. **Open Settings**
   - Menu: File → Preferences → Settings (Windows/Linux)
   - Menu: Code → Preferences → Settings (macOS)
   - Shortcut: `Ctrl+,` or `Cmd+,`

2. **Search for "ErrPilot"**

3. **Configure settings** in the UI

### Via settings.json

1. **Open settings.json**
   - Command Palette: `Preferences: Open Settings (JSON)`

2. **Add ErrPilot settings** (see examples below)

### Via Command Palette

1. **Run: ErrPilot: Settings**

2. **Configure in the settings panel**

---

## Provider Settings

### `errpilot.provider`

**Type:** `string`  
**Default:** `""`  
**Description:** Provider override for ErrPilot.

**Values:** `ollama`, `lmstudio`, `openai`, `anthropic`, `google`, `mistral`, `deepseek`, `xai`, `alibaba`, `kimi`, `zai`, `nvidia`, `meta-llama`, `meta`, `nemotron`, `openai-compatible`, `groq`, `together`, `fireworks`, `deepinfra`, `openrouter`, `cerebras`, `sambanova`, `azure`, `perplexity`, `ai21`, `cohere`, `huggingface`, `bedrock`, `chutes`

**Example:**
```json
{
  "errpilot.provider": "ollama"
}
```

---

### `errpilot.model`

**Type:** `string`  
**Default:** `""`  
**Description:** Model override for the selected provider.

**Example:**
```json
{
  "errpilot.model": "qwen3.5:4b"
}
```

---

### `errpilot.apiKey` (deprecated)

**Type:** `string`  
**Default:** `""`  
**Description:** Legacy API key override for the selected provider.

**Security:** Do not put secrets in `settings.json` — it is plaintext and may be
synced across machines. API keys are stored in VS Code **SecretStorage** (the OS
keychain), scoped to the selected provider so credentials are never reused after
a provider switch. Run `ErrPilot: Set API Key` from the command palette, or
enter the key in the extension's Settings view. A legacy value in this setting
is migrated to SecretStorage once at activation and then removed.

---

### `errpilot.baseUrl`

**Type:** `string`  
**Default:** `""`  
**Description:** Base URL override for OpenAI-compatible providers.

**Example:**
```json
{
  "errpilot.baseUrl": "http://localhost:11434/v1"
}
```

---

### `errpilot.prompt`

**Type:** `string`  
**Default:** `""`  
**Description:** Prompt template name to force-apply.

**Example:**
```json
{
  "errpilot.prompt": "django"
}
```

---

## Cache Settings

### `errpilot.cache`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Enable response caching.

**Example:**
```json
{
  "errpilot.cache": true
}
```

---

### `errpilot.cacheTtlHours`

**Type:** `number`  
**Default:** `48`  
**Description:** Cache TTL in hours.

**Example:**
```json
{
  "errpilot.cacheTtlHours": 24
}
```

---

## Signature Cache Settings

### `errpilot.signatureCachePersist`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Persist signature diff cache to disk for faster previews.

**Example:**
```json
{
  "errpilot.signatureCachePersist": true
}
```

---

### `errpilot.signatureCacheMax`

**Type:** `number`  
**Default:** `50`  
**Description:** Maximum number of signature diffs to keep in memory.

**Example:**
```json
{
  "errpilot.signatureCacheMax": 100
}
```

---

### `errpilot.signatureHistoryMax`

**Type:** `number`  
**Default:** `20`  
**Description:** Maximum number of signature entries to keep in the recent list.

**Example:**
```json
{
  "errpilot.signatureHistoryMax": 50
}
```

---

## Redaction Settings

### `errpilot.redact`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Redact secrets from prompts.

**Example:**
```json
{
  "errpilot.redact": true
}
```

---

### `errpilot.redactEmails`

**Type:** `boolean`  
**Default:** `false`  
**Description:** Redact emails from prompts.

**Example:**
```json
{
  "errpilot.redactEmails": true
}
```

---

## UI Settings

### `errpilot.theme`

**Type:** `string`  
**Default:** `""`  
**Description:** Theme override.

**Values:** `neon`, `mono`, `ocean`

**Example:**
```json
{
  "errpilot.theme": "ocean"
}
```

---

### `errpilot.compact`

**Type:** `boolean`  
**Default:** `false`  
**Description:** Use compact output mode.

**Example:**
```json
{
  "errpilot.compact": true
}
```

---

### `errpilot.highlight`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Enable syntax highlighting in responses.

**Example:**
```json
{
  "errpilot.highlight": true
}
```

---

### `errpilot.security`

**Type:** `boolean`  
**Default:** `false`  
**Description:** Add security-focused guidance to responses.

**Example:**
```json
{
  "errpilot.security": true
}
```

---

### `errpilot.debug`

**Type:** `boolean`  
**Default:** `false`  
**Description:** Show debug metadata in responses.

**Example:**
```json
{
  "errpilot.debug": true
}
```

---

## Terminal Settings

### `errpilot.terminalCapture`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Capture terminal output for ErrPilot summaries.

**Example:**
```json
{
  "errpilot.terminalCapture": true
}
```

---

### `errpilot.terminalCaptureMaxChars`

**Type:** `number`  
**Default:** `12000`  
**Description:** Maximum characters to retain from terminal output.

**Example:**
```json
{
  "errpilot.terminalCaptureMaxChars": 20000
}
```

---

### `errpilot.terminalAutoSummary`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Automatically summarize terminal output when error patterns are detected.

**Example:**
```json
{
  "errpilot.terminalAutoSummary": false
}
```

---

### `errpilot.terminalAutoCooldownMs`

**Type:** `number`  
**Default:** `15000`  
**Description:** Cooldown between auto terminal summaries (ms).

**Example:**
```json
{
  "errpilot.terminalAutoCooldownMs": 30000
}
```

---

### `errpilot.terminalAutoNotify`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Show a notification when auto terminal summaries are ready.

**Example:**
```json
{
  "errpilot.terminalAutoNotify": false
}
```

---

## Status Bar Settings

### `errpilot.statusAnimationMs`

**Type:** `number`  
**Default:** `1000`  
**Description:** Status bar animation interval (ms).

**Example:**
```json
{
  "errpilot.statusAnimationMs": 2000
}
```

---

### `errpilot.statusAnimationEnabled`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Enable animated status bar messages.

**Example:**
```json
{
  "errpilot.statusAnimationEnabled": false
}
```

---

### `errpilot.updateDotFadeMs`

**Type:** `number`  
**Default:** `4000`  
**Description:** Duration for update dot fade-out (ms).

**Example:**
```json
{
  "errpilot.updateDotFadeMs": 6000
}
```

---

### `errpilot.updateDotPulseEnabled`

**Type:** `boolean`  
**Default:** `true`  
**Description:** Enable pulse animation on update dots.

**Example:**
```json
{
  "errpilot.updateDotPulseEnabled": false
}
```

---

### `errpilot.updateDotColors`

**Type:** `object`  
**Default:**
```json
{
  "error": "#ef4444",
  "warning": "#f59e0b",
  "info": ""
}
```
**Description:** Override update dot colors (hex). Leave info empty to use theme accent.

**Example:**
```json
{
  "errpilot.updateDotColors": {
    "error": "#ff0000",
    "warning": "#ffa500",
    "info": "#00ff00"
  }
}
```

---

## Fix Safety Settings

### `errpilot.fixSafetyHighThreshold`

**Type:** `number`  
**Default:** `75`  
**Description:** Safety score threshold for High rating (0-100).

**Example:**
```json
{
  "errpilot.fixSafetyHighThreshold": 80
}
```

---

### `errpilot.fixSafetyMediumThreshold`

**Type:** `number`  
**Default:** `50`  
**Description:** Safety score threshold for Medium rating (0-100).

**Example:**
```json
{
  "errpilot.fixSafetyMediumThreshold": 60
}
```

---

## Settings JSON Example

Here's a complete example configuration:

```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b",
  "errpilot.cache": true,
  "errpilot.cacheTtlHours": 48,
  "errpilot.signatureCachePersist": true,
  "errpilot.signatureCacheMax": 50,
  "errpilot.signatureHistoryMax": 20,
  "errpilot.redact": true,
  "errpilot.redactEmails": false,
  "errpilot.theme": "neon",
  "errpilot.compact": false,
  "errpilot.highlight": true,
  "errpilot.security": false,
  "errpilot.debug": false,
  "errpilot.terminalCapture": true,
  "errpilot.terminalCaptureMaxChars": 12000,
  "errpilot.terminalAutoSummary": true,
  "errpilot.terminalAutoCooldownMs": 15000,
  "errpilot.terminalAutoNotify": true,
  "errpilot.statusAnimationMs": 1000,
  "errpilot.statusAnimationEnabled": true,
  "errpilot.updateDotFadeMs": 4000,
  "errpilot.updateDotPulseEnabled": true,
  "errpilot.updateDotColors": {
    "error": "#ef4444",
    "warning": "#f59e0b",
    "info": ""
  },
  "errpilot.fixSafetyHighThreshold": 75,
  "errpilot.fixSafetyMediumThreshold": 50
}
```

---

## Workspace Settings

Configure settings per-workspace by adding to `.vscode/settings.json`:

```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b",
  "errpilot.terminalAutoSummary": true
}
```

---

## Profiles

Export and import settings profiles:

### Export Settings

1. **Open ErrPilot Settings panel**
2. **Click "Export Settings"**
3. **Save the JSON file**

### Import Settings

1. **Open ErrPilot Settings panel**
2. **Click "Import Settings"**
3. **Select the JSON file**

---

## Environment Variables

Some settings can be overridden via environment variables:

| Variable | Setting |
|----------|---------|
| `ERRPILOT_PROVIDER` | `errpilot.provider` |
| `ERRPILOT_MODEL` | `errpilot.model` |
| `ERRPILOT_API_KEY` | SecretStorage (`ErrPilot: Set API Key`) |
| `ERRPILOT_BASE_URL` | `errpilot.baseUrl` |
| `ERRPILOT_PROMPTS_DIR` | Prompt templates directory |

---

## Tips

### Provider-Specific Configurations

**Local Development (Ollama):**
```json
{
  "errpilot.provider": "ollama",
  "errpilot.ollamaModel": "qwen3.5:4b",
  "errpilot.cache": true,
  "errpilot.terminalAutoSummary": true
}
```

**Cloud Provider (OpenAI):**
```json
{
  "errpilot.provider": "openai",
  "errpilot.openaiKey": "sk-your-key",
  "errpilot.openaiModel": "gpt-4.1-mini",
  "errpilot.redact": true
}
```

**CI/CD Integration:**
```json
{
  "errpilot.provider": "openai",
  "errpilot.compact": true,
  "errpilot.statusAnimationEnabled": false
}
```

---

## Troubleshooting

### Settings Not Applying

1. **Reload the window** — "Developer: Reload Window"
2. **Check settings scope** — User vs Workspace settings
3. **Verify JSON syntax** — Use the JSON validator

### Provider Not Working

1. **Run: ErrPilot: Providers Doctor**
2. **Check API keys** — Ensure they're set correctly
3. **Verify model names** — Check for typos

### Cache Issues

1. **Clear cache** — Disable and re-enable
2. **Check cache TTL** — Adjust if needed
3. **Restart VS Code** — Full restart

---

## Next Steps

- [Features Guide](features.md) — Explore all features
- [Commands Reference](commands.md) — All available commands
- [Provider Setup](../../../docs/guides/provider-setup.md) — Configure AI providers

---

<div align="center">

**Configured?** [Explore the features](features.md) 🚀

</div>
