# `errpilot diagnose` — Run Diagnostics

**Show environment and provider diagnostics.**

---

## Synopsis

```bash
errpilot diagnose
```

```bash
errpilot diagnose --json
errpilot diagnose --provider openai --model gpt-5-mini
errpilot diagnose --provider-fallbacks openai,anthropic --no-provider-auto-fallback
```
---

## Description

The `diagnose` command runs a quick diagnostic check on your ErrPilot environment and provider configuration.

It shows:

- Node.js version and platform
- Current provider and model
- Cache and redaction status
- Provider connectivity (for Ollama)
- API key configuration (for cloud providers)
- Provider fallback mode and fallback chain

---

## Usage

### Run Diagnostics

```bash
errpilot diagnose
```

### JSON Output (CI)

```bash
errpilot diagnose --json
```

---

## Example Output

```
  🩺 ErrPilot Diagnostics
  ────────────────────────────
  Node: v20.10.0
  Platform: darwin arm64
  Provider: ollama
  Model: qwen3.5:4b
  Redaction: enabled
  Cache: enabled (48h)
  Ollama reachable: yes
  Ollama host: http://localhost:11434
```

For cloud providers:

```
  🩺 ErrPilot Diagnostics
  ────────────────────────────
  Node: v20.10.0
  Platform: darwin arm64
  Provider: openai
  Model: gpt-4.1-mini
  Redaction: enabled
  Cache: enabled (48h)
  Base URL: https://api.openai.com/v1
  API key set: yes (OPENAI_API_KEY)
```

---

## Information Displayed

| Field | Description |
|-------|-------------|
| Node | Node.js version |
| Platform | OS and architecture |
| Provider | Current LLM provider |
| Model | Current model |
| Provider fallback | Fallback mode and manual chain |
| Redaction | Secret redaction status |
| Cache | Cache status and TTL |
| Ollama reachable | Ollama connectivity |
| Ollama host | Ollama server URL |
| Base URL | Cloud provider base URL |
| API key set | API key configuration status |

---

## When to Use

Run `diagnose` when:

- Setting up ErrPilot for the first time
- Troubleshooting provider issues
- Verifying configuration
- Debugging connectivity issues

---

## Examples

### First-Time Setup Check

```bash
# After configuration
errpilot config set provider openai
errpilot config set openaiKey sk-...
errpilot diagnose
```

### Troubleshooting

```bash
# Check configuration
errpilot diagnose

# If Ollama not reachable
errpilot providers doctor --provider ollama
```

### Verify Provider Switch

```bash
# Switch provider
errpilot config set provider anthropic

# Verify
errpilot diagnose
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot providers doctor`](providers.md) | Detailed provider checks |
| [`errpilot config`](config.md) | View configuration |
| [`errpilot providers`](providers.md) | List providers |

---

## Troubleshooting

### Ollama Not Reachable

```bash
# Start Ollama
ollama serve

# Re-run diagnose
errpilot diagnose
```

### API Key Missing

```bash
# Set API key
errpilot config set openaiKey sk-...

# Verify
errpilot diagnose
```

### Wrong Model

```bash
# Check available models
errpilot providers doctor --all-models

# Set correct model
errpilot config set openaiModel gpt-4.1-mini
```

---

## Tips

### Quick Health Check

```bash
errpilot diagnose && errpilot "test"
```

### CI Setup Verification

In CI, verify configuration:

```bash
errpilot diagnose
```

### Full Diagnostic

For more detailed provider checks:

```bash
errpilot providers doctor
errpilot providers doctor --all-models
```

---

## Next Steps

- [Providers Command](providers.md) — Detailed provider diagnostics
- [Configuration Guide](../configuration.md) — Complete configuration reference
- [Getting Started](../getting-started.md) — Setup guide

---

<div align="center">

**All green?** [Start analyzing errors](../getting-started.md) 🚀

</div>
