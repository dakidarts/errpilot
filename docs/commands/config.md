# `errpilot config` — Manage Configuration

**View and modify ErrPilot configuration.**

---

## Synopsis

```bash
errpilot config <subcommand> [options]
```

---

## Description

The `config` command manages ErrPilot's configuration settings including provider, model, API keys, and behavior options.

**Python CLI note:** Python uses snake_case keys (e.g., `openai_key`, `request_timeout`). The Node CLI uses camelCase (e.g., `openaiKey`, `requestTimeout`).

Configuration is stored in a platform-specific location and persists between sessions.

---

## Subcommands

### `errpilot config set <key> <value>`

Set a configuration value.

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-your-key-here
errpilot config set theme neon
```

**Examples:**

```bash
# Set provider
errpilot config set provider ollama

# Set Ollama model
errpilot config set ollamaModel qwen3.5:4b

# Set OpenAI key
errpilot config set openaiKey sk-proj-xxxxxxxxxxxx

# Set theme
errpilot config set theme ocean

# Enable cache
errpilot config set cache true

# Set cache TTL
errpilot config set cacheTtlHours 48
```

**Note:** API keys are stored but displayed as `****` for security.

---

### `errpilot config get <key>`

Get a specific configuration value.

```bash
errpilot config get provider
errpilot config get ollamaModel
errpilot config get openaiKey
```

**Examples:**

```bash
# Check current provider
errpilot config get provider

# Check current model
errpilot config get ollamaModel

# Check if API key is set (shows masked)
errpilot config get openaiKey
```

---

### `errpilot config list`

List all configuration values.

```bash
errpilot config list
```

**Example Output:**

```
  ⚙️  ErrPilot Configuration
  ─────────────────────────
  provider: openai
  openaiModel: gpt-4.1-mini
  ollamaHost: http://localhost:11434
  cache: true
  cacheTtlHours: 48
  redact: true
  theme: neon
```

---

### `errpilot config reset`

Reset all configuration to defaults.

```bash
errpilot config reset
```

This restores all settings to their default values:

| Key | Default |
|-----|---------|
| `provider` | `ollama` |
| `ollamaModel` | `mistral` |
| `openaiModel` | `gpt-4.1-mini` |
| `ollamaHost` | `http://localhost:11434` |
| `cache` | `true` |
| `cacheTtlHours` | `48` |
| `redact` | `true` |
| `theme` | `neon` |

---

## Configuration Keys

### Provider Settings

| Key | Description | Default |
|-----|-------------|---------|
| `provider` | LLM provider | `ollama` |
| `ollamaHost` | Ollama server URL | `http://localhost:11434` |
| `ollamaModel` | Ollama model | `mistral` |
| `openaiKey` | OpenAI API key | `""` |
| `openaiModel` | OpenAI model | `gpt-4.1-mini` |
| `anthropicKey` | Anthropic API key | `""` |
| `anthropicModel` | Anthropic model | `""` |
| `googleKey` | Google API key | `""` |
| `googleModel` | Google model | `""` |
| `xaiKey` | xAI (Grok) API key | `""` |
| `xaiModel` | xAI (Grok) model | `""` |

See [Configuration Guide](../configuration.md) for all provider keys.

### Behavior Settings

| Key | Description | Default |
|-----|-------------|---------|
| `cache` | Enable caching | `true` |
| `cacheTtlHours` | Cache TTL (hours) | `48` |
| `redact` | Enable redaction | `true` |
| `redactEmails` | Redact emails | `false` |
| `theme` | Color theme | `neon` |
| `customThemes` | Custom themes | `{}` |
| `customThemesOnly` | Custom themes only | `false` |
| `telemetry` | Enable anonymous telemetry (opt-in) | `false` |
| `telemetryEndpoint` | Telemetry endpoint URL | `""` |

---

## Examples

### Initial Setup

```bash
# Configure for OpenAI
errpilot config set provider openai
errpilot config set openaiKey sk-your-key-here
errpilot config set openaiModel gpt-4.1-mini

# Configure for Meta Llama API (official)
errpilot config set provider meta-llama
errpilot config set llamaKey xxxxxxxxxxxx
errpilot config set llamaModel llama-4-scout-17b-16e-instruct

# Configure for Ollama
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b
```

### Change Theme

```bash
errpilot config set theme ocean
```

### Verify Configuration

```bash
errpilot config list
errpilot config get provider
```

### Reset and Start Fresh

```bash
errpilot config reset
errpilot config list
```

---

## Environment Variables

Configuration can also be set via environment variables:

| Environment Variable | Config Key |
|---------------------|------------|
| `OPENAI_API_KEY` | `openaiKey` |
| `ANTHROPIC_API_KEY` | `anthropicKey` |
| `GOOGLE_API_KEY` | `googleKey` |
| `MISTRAL_API_KEY` | `mistralKey` |
| `DASHSCOPE_API_KEY` | `alibabaKey` |
| `MOONSHOT_API_KEY` | `kimiKey` |
| `MINIMAX_API_KEY` | `minimaxKey` |
| `DEEPSEEK_API_KEY` | `deepseekKey` |
| `ZAI_API_KEY` | `zaiKey` |
| `LLAMA_API_KEY` | `llamaKey` |
| `NVIDIA_API_KEY` | `nvidiaKey` |
| `XAI_API_KEY` | `xaiKey` |
| `ERRPILOT_API_KEY` | `openaiCompatibleKey` |

Environment variables take precedence over stored configuration.

---

## Command-Line Overrides

Any configuration can be overridden via command-line flags:

```bash
# Override provider
errpilot --provider openai "error"

# Override model
errpilot --model gpt-4.1-mini "error"

# Override API key
errpilot --api-key sk-... "error"

# Override theme
errpilot --theme sunset "error"
```

---

## Configuration File Location

| Platform | Location |
|----------|----------|
| macOS | `~/Library/Application Support/errpilot/config` |
| Linux | `~/.config/errpilot/config` |
| Windows | `%APPDATA%\errpilot\config` |

---

## Tips

### Quick Provider Switch

Use command-line flags for temporary provider changes:

```bash
# Use configured provider
errpilot "error"

# Temporarily use OpenAI
errpilot --provider openai "error"
```

### Secure API Keys

Consider using environment variables for API keys in CI:

```bash
export OPENAI_API_KEY=sk-...
errpilot "error"
```

### Check Provider Status

After configuration, verify it works:

```bash
errpilot providers doctor
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot providers`](providers.md) | List and diagnose providers |
| [`errpilot diagnose`](diagnose.md) | Run diagnostics |
| [`errpilot themes`](themes.md) | Manage themes |

---

## Troubleshooting

### Key Not Set

```bash
errpilot config get openaiKey
# If empty, set it:
errpilot config set openaiKey sk-...
```

### Provider Not Working

```bash
# Check configuration
errpilot config list

# Run diagnostics
errpilot providers doctor
```

### Reset Everything

```bash
errpilot config reset
```

---

## Next Steps

- [Configuration Guide](../configuration.md) — Complete configuration reference
- [Provider Setup](../guides/provider-setup.md) — Detailed provider configuration
- [Providers Command](providers.md) — List and diagnose providers

---

<div align="center">

**Configured?** Check [Provider Setup](../guides/provider-setup.md) for details 🚀

</div>
