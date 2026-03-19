# Provider Setup Guide

**Detailed setup instructions for all supported providers.**

---

## Table of Contents

- [Quick Start](#quick-start)
- [Local Providers](#local-providers)
- [Cloud Providers](#cloud-providers)
- [OpenAI-Compatible](#openai-compatible)
- [Provider Comparison](#provider-comparison)
- [Troubleshooting](#troubleshooting)

---

## Quick Start

### 1. Choose a Provider

- **Local (Free, Private)**: Ollama or LM Studio
- **Cloud (Best Quality)**: OpenAI, Anthropic, Google
- **Cost-Effective Cloud**: DeepSeek, Z.ai

### 2. Configure

```bash
# Set provider
errpilot config set provider <provider-id>

# Set API key (if required)
errpilot config set <provider>Key your-api-key

# Set model
errpilot config set <provider>Model model-name
```

### 3. Verify

```bash
errpilot providers doctor
errpilot "test error"
```

---

## Local Providers

### Ollama

Ollama runs locally on your machine — free and private.

**Installation:**

1. Install from [ollama.ai](https://ollama.ai)
2. Pull a model: `ollama pull qwen3.5:4b`

**Configuration:**

```bash
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b
```

**Recommended Models:**

| Model | Size | Quality | Speed |
|-------|------|---------|-------|
| `qwen3.5:4b` | 4B | Good | Fast |
| `llama3.1:8b` | 8B | Good | Fast |
| `mistral:7b` | 7B | Good | Fast |
| `codellama:7b` | 7B | Good for code | Fast |

**Verify:**

```bash
errpilot providers doctor --provider ollama
errpilot "TypeError: x is not a function"
```

**Troubleshooting:**

```bash
# Start Ollama
ollama serve

# List models
ollama list

# Pull a model
ollama pull qwen3.5:4b
```

---

### LM Studio

LM Studio runs locally and exposes a simple API endpoint.

**Configuration:**

```bash
errpilot config set provider lmstudio
errpilot config set lmstudioHost http://localhost:1234
errpilot config set lmstudioModel <model>
```

**Verify:**

```bash
errpilot providers doctor --provider lmstudio
```

---

## Cloud Providers

### OpenAI

Best overall quality for error analysis.

**Get API Key:**

1. Sign up at [platform.openai.com](https://platform.openai.com)
2. Create API key in dashboard

**Configuration:**

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-proj-xxxxxxxxxxxx
errpilot config set openaiModel gpt-4o-mini
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gpt-4o-mini` | Good | Fast | Low |
| `gpt-4o` | Best | Medium | Medium |
| `gpt-4-turbo` | Best | Medium | Medium |

**Environment Variable:**

```bash
export OPENAI_API_KEY=sk-proj-xxxxxxxxxxxx
errpilot "error"
```

---

### xAI (Grok)

Great for fast, direct troubleshooting with Grok.

**Get API Key:**

1. Sign up at [console.x.ai](https://console.x.ai)
2. Create API key

**Configuration:**

```bash
errpilot config set provider xai
errpilot config set xaiKey xai-xxxxxxxxxxxx
errpilot config set xaiModel grok-2-latest
```

**Recommended Models (Current):**

| Model | Notes |
|-------|-------|
| `grok-4.20-beta-0309-reasoning` | Latest flagship reasoning model, 2M context |
| `grok-4.20-beta-0309-non-reasoning` | Latency‑focused variant, 2M context |
| `grok-4-1-fast-reasoning` | Cost‑efficient reasoning, 2M context |
| `grok-4-1-fast-non-reasoning` | Cost‑efficient non‑reasoning, 2M context |
| `grok-4-fast-reasoning` | Cost‑efficient reasoning, 2M context |
| `grok-4-fast-non-reasoning` | Cost‑efficient non‑reasoning, 2M context |
| `grok-code-fast-1` | Code‑optimized, 256K context |
| `grok-4` | Highest quality, 256K context |

**Legacy Models (Still Supported):**

| Model | Notes |
|-------|-------|
| `grok-3` | Flagship Grok 3 |
| `grok-3-mini` | Smaller Grok 3 |
| `grok-2-1212` | Grok 2 (text) |

**Environment Variable:**

```bash
export XAI_API_KEY=xai-xxxxxxxxxxxx
```

---

### Anthropic (Claude)

Excellent for detailed explanations.

**Get API Key:**

1. Sign up at [console.anthropic.com](https://console.anthropic.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider anthropic
errpilot config set anthropicKey sk-ant-xxxxxxxxxxxx
errpilot config set anthropicModel claude-sonnet-4-5-20250929
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `claude-sonnet-4-5-20250929` | Best | Fast | Medium |
| `claude-3-5-haiku-20241022` | Good | Fastest | Low |
| `claude-3-opus-20240229` | Best | Slow | High |

**Environment Variable:**

```bash
export ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxx
```

---

### Google (Gemini)

Good balance of quality and cost.

**Get API Key:**

1. Sign up at [aistudio.google.com](https://aistudio.google.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider google
errpilot config set googleKey xxxxxxxxxxxx
errpilot config set googleModel gemini-1.5-pro
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `gemini-1.5-pro` | Best | Medium | Medium |
| `gemini-1.5-flash` | Good | Fast | Low |

**Environment Variable:**

```bash
export GOOGLE_API_KEY=xxxxxxxxxxxx
```

---

### Mistral

European provider with good models.

**Get API Key:**

1. Sign up at [console.mistral.ai](https://console.mistral.ai)
2. Create API key

**Configuration:**

```bash
errpilot config set provider mistral
errpilot config set mistralKey xxxxxxxxxxxx
errpilot config set mistralModel mistral-large-latest
```

**Recommended Models:**

| Model | Quality | Speed | Cost |
|-------|---------|-------|------|
| `mistral-large-latest` | Best | Medium | Medium |
| `mistral-medium-latest` | Good | Fast | Low |

---

### Alibaba (Qwen/DashScope)

Access to Qwen models via API.

**Get API Key:**

1. Sign up at DashScope
2. Create API key

**Configuration:**

```bash
errpilot config set provider alibaba
errpilot config set alibabaKey xxxxxxxxxxxx
errpilot config set alibabaModel qwen-max
```

---

### DeepSeek

Cost-effective Chinese provider.

**Get API Key:**

1. Sign up at [platform.deepseek.com](https://platform.deepseek.com)
2. Create API key

**Configuration:**

```bash
errpilot config set provider deepseek
errpilot config set deepseekKey xxxxxxxxxxxx
errpilot config set deepseekModel deepseek-chat
```

---

### Z.ai (GLM)

Chinese provider with GLM models.

**Get API Key:**

1. Sign up at Z.ai
2. Create API key

**Configuration:**

```bash
errpilot config set provider zai
errpilot config set zaiKey xxxxxxxxxxxx
errpilot config set zaiModel glm-4
```

---

### Meta Llama API (official)

**Get API Key:**

1. Sign up for Meta's Llama API access
2. Create a `LLAMA_API_KEY`

**Configuration:**

```bash
errpilot config set provider meta-llama
errpilot config set llamaKey xxxxxxxxxxxx
errpilot config set llamaModel llama-3.1-70b-instruct
```

---

### NVIDIA (NIM)

Access to Meta and Nemotron models.

**Get API Key:**

1. Sign up at [build.nvidia.com](https://build.nvidia.com)
2. Create API key

**Configuration:**

```bash
# For Meta models (via NIM)
errpilot config set provider meta
errpilot config set nvidiaKey xxxxxxxxxxxx
errpilot config set metaModel meta-llama-3.1-70b-instruct

# For Nemotron models
errpilot config set provider nemotron
errpilot config set nvidiaKey xxxxxxxxxxxx
errpilot config set nemotronModel nemotron-4-340b-instruct
```

---

## OpenAI-Compatible

### Custom Endpoints

For providers using OpenAI's API format.

**Configuration:**

```bash
errpilot config set provider openai-compatible
errpilot config set openaiCompatibleKey your-api-key
errpilot config set openaiCompatibleModel your-model
```

**With Custom Base URL:**

```bash
errpilot --base-url https://api.example.com/v1 \
  --api-key sk-... \
  --model your-model \
  "error"
```

**Popular Compatible Providers:**

| Provider | Typical Base URL |
|----------|-------------------|
| vLLM | `http://localhost:8000/v1` |
| LocalAI | `http://localhost:8080/v1` |
| Text Generation WebUI | `http://localhost:5000/v1` |
| llama.cpp server | `http://localhost:8080/v1` |
| LM Studio (if OpenAI mode) | `http://localhost:1234/v1` |
| Together | `https://api.together.xyz/v1` |
| Anyscale | `https://api.endpoints.anyscale.com/v1` |

---

## Provider Comparison

### Quality Ranking

1. **OpenAI (GPT-4o)** — Best overall
2. **Anthropic (Claude)** — Best explanations
3. **Google (Gemini)** — Good balance
4. **Mistral** — Good European option
5. **Ollama (Local)** — Best for privacy

### Speed Ranking

1. **Ollama (Local)** — Fastest (no network)
2. **Haiku (Anthropic)** — Very fast
3. **GPT-4o-mini** — Fast
4. **Gemini Flash** — Fast

### Cost Ranking (Low to High)

1. **Ollama** — Free
2. **DeepSeek** — Very low
3. **GPT-4o-mini** — Low
4. **Haiku** — Low
5. **GPT-4o** — Medium
6. **Claude Sonnet** — Medium
7. **GPT-4-Turbo** — Medium-High
8. **Claude Opus** — High

---

## Environment Variables

Set API keys via environment:

```bash
# OpenAI
export OPENAI_API_KEY=sk-proj-...

# Anthropic
export ANTHROPIC_API_KEY=sk-ant-...

# Google
export GOOGLE_API_KEY=...

# Mistral
export MISTRAL_API_KEY=...

# DeepSeek
export DEEPSEEK_API_KEY=...

# NVIDIA
export NVIDIA_API_KEY=...

# xAI
export XAI_API_KEY=...

# OpenAI-Compatible
export ERRPILOT_API_KEY=...
```

Then use without storing keys:

```bash
errpilot config set provider openai
errpilot "error"
```

---

## Troubleshooting

### Provider Not Working

```bash
# Check configuration
errpilot config list

# Run diagnostics
errpilot providers doctor

# Check specific provider
errpilot providers doctor --provider openai
```

### API Key Issues

```bash
# Verify key is set
errpilot config get openaiKey

# Re-set the key
errpilot config set openaiKey sk-...
```

### Model Not Found

```bash
# List available models
errpilot providers doctor --all-models

# Set correct model
errpilot config set openaiModel gpt-4o-mini
```

### Ollama Not Found

```bash
# Start Ollama
ollama serve

# Pull model
ollama pull qwen3.5:4b

# Check connectivity
errpilot providers doctor --provider ollama
```

### Rate Limits

If you hit rate limits:

1. Switch to a different provider
2. Use a smaller model
3. Enable caching: `errpilot config set cache true`

---

## Tips

### Start with Ollama

For development, start with local Ollama:

```bash
ollama pull qwen3.5:4b
errpilot config set provider ollama
```

### Use Cloud for Production

For best results in CI/production:

```bash
errpilot config set provider openai
errpilot config set openaiModel gpt-4o
```

### Switch Per Command

Use flags to temporarily switch:

```bash
# Default is Ollama
errpilot "error"

# Use OpenAI for this one
errpilot --provider openai --model gpt-4o "error"
```

### Monitor Usage

Check your provider's dashboard for usage and costs.

---

## Next Steps

- [Configuration Guide](../configuration.md) — Complete configuration reference
- [Getting Started](../getting-started.md) — Quick start guide
- [CI Integration](ci-integration.md) — Set up in CI/CD

---

<div align="center">

**Provider configured?** [Start analyzing errors](../getting-started.md) 🚀

</div>
