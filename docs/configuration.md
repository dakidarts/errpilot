# Configuration Guide

**Complete reference for configuring ErrPilot.**

---

## Table of Contents

- [Quick Setup](#quick-setup)
- [Configuration Commands](#configuration-commands)
- [Provider Configuration](#provider-configuration)
- [All Configuration Options](#all-configuration-options)
- [Environment Variables](#environment-variables)
- [Configuration File Location](#configuration-file-location)

---

## Quick Setup

### Set Provider and Model

```bash
# Local (Ollama)
errpilot config set provider ollama
errpilot config set ollamaHost http://localhost:11434
errpilot config set ollamaModel qwen3.5:4b

# Local (LM Studio)
errpilot config set provider lmstudio
errpilot config set lmstudioHost http://localhost:1234
errpilot config set lmstudioModel llama-3.1-8b-instruct

# OpenAI
errpilot config set provider openai
errpilot config set openaiKey sk-your-key-here
errpilot config set openaiModel gpt-4.1-mini

# Anthropic
errpilot config set provider anthropic
errpilot config set anthropicKey sk-your-key-here
errpilot config set anthropicModel claude-sonnet-4-20250514
```

### View and Reset

```bash
# View all config
errpilot config list

# Get specific value
errpilot config get provider

# Reset to defaults
errpilot config reset
```

---

## Configuration Commands

### `errpilot config set <key> <value>`

Set a configuration value.

```bash
errpilot config set provider openai
errpilot config set theme neon
errpilot config set cache true
```

**Sensitive values:** API keys are stored but displayed as `****` for security.

### `errpilot config get <key>`

Get a specific configuration value.

```bash
errpilot config get provider
errpilot config get ollamaModel
```

### `errpilot config list`

List all configuration values.

```bash
errpilot config list
```

Example output:
```
  ⚙️  ErrPilot Configuration
  ─────────────────────────
  provider: openai
  openaiModel: gpt-4.1-mini
  cache: true
  cacheTtlHours: 48
  redact: true
  theme: neon
  request_timeout: 30
  request_retries: 1
  retry_backoff: 0.4
```

### `errpilot config reset`

Reset all configuration to defaults.

```bash
errpilot config reset
```

---

## Provider Configuration

### Supported Providers

| Provider | Provider ID | API Key Config | API Key Env | Model Config |
|----------|-------------|----------------|-------------|--------------|
| Ollama | `ollama` | N/A | N/A | `ollamaModel` |
| LM Studio | `lmstudio` | N/A | N/A | `lmstudioModel` |
| OpenAI | `openai` | `openaiKey` | `OPENAI_API_KEY` | `openaiModel` |
| Anthropic | `anthropic` | `anthropicKey` | `ANTHROPIC_API_KEY` | `anthropicModel` |
| Google (Gemini) | `google` | `googleKey` | `GOOGLE_API_KEY` | `googleModel` |
| Mistral | `mistral` | `mistralKey` | `MISTRAL_API_KEY` | `mistralModel` |
| Alibaba/Qwen | `alibaba` | `alibabaKey` | `DASHSCOPE_API_KEY` | `alibabaModel` |
| Kimi (Moonshot) | `kimi` | `kimiKey` | `MOONSHOT_API_KEY` | `kimiModel` |
| MiniMax (Python CLI only) | `minimax` | `minimax_key` | `MINIMAX_API_KEY` | `minimax_model` |
| DeepSeek | `deepseek` | `deepseekKey` | `DEEPSEEK_API_KEY` | `deepseekModel` |
| Z.ai/GLM | `zai` | `zaiKey` | `ZAI_API_KEY` | `zaiModel` |
| NVIDIA (NIM) | `nvidia` | `nvidiaKey` | `NVIDIA_API_KEY` | `nvidiaModel` |
| xAI (Grok) | `xai` | `xaiKey` | `XAI_API_KEY` | `xaiModel` |
| Meta Llama API (official) | `meta-llama` | `llamaKey` | `LLAMA_API_KEY` | `llamaModel` |
| Meta (via NIM) | `meta` | `nvidiaKey` | `NVIDIA_API_KEY` | `metaModel` |
| Nemotron (via NIM) | `nemotron` | `nvidiaKey` | `NVIDIA_API_KEY` | `nemotronModel` |
| OpenAI-Compatible | `openai-compatible` | `openaiCompatibleKey` | `ERRPILOT_API_KEY` | `openaiCompatibleModel` |
| Groq (LPU inference) | `groq` | `groqKey` | `GROQ_API_KEY` | `groqModel` |
| Together AI | `together` | `togetherKey` | `TOGETHER_API_KEY` | `togetherModel` |
| Fireworks AI | `fireworks` | `fireworksKey` | `FIREWORKS_API_KEY` | `fireworksModel` |
| DeepInfra | `deepinfra` | `deepinfraKey` | `DEEPINFRA_API_KEY` | `deepinfraModel` |
| OpenRouter | `openrouter` | `openrouterKey` | `OPENROUTER_API_KEY` | `openrouterModel` |
| Cerebras | `cerebras` | `cerebrasKey` | `CEREBRAS_API_KEY` | `cerebrasModel` |
| SambaNova | `sambanova` | `sambanovaKey` | `SAMBANOVA_API_KEY` | `sambanovaModel` |
| Azure OpenAI | `azure` | `azureKey` | `AZURE_OPENAI_API_KEY` | `azureModel` |
| Perplexity (Sonar) | `perplexity` | `perplexityKey` | `PERPLEXITY_API_KEY` | `perplexityModel` |
| AI21 Labs (Jamba) | `ai21` | `ai21Key` | `AI21_API_KEY` | `ai21Model` |
| Cohere | `cohere` | `cohereKey` | `COHERE_API_KEY` | `cohereModel` |
| Hugging Face Inference | `huggingface` | `huggingfaceKey` | `HF_TOKEN` | `huggingfaceModel` |
| AWS Bedrock (OpenAI-compatible) | `bedrock` | `bedrockKey` | `AWS_BEARER_TOKEN_BEDROCK` | `bedrockModel` |
| Chutes.ai | `chutes` | `chutesKey` | `CHUTES_API_KEY` | `chutesModel` |

The table uses Node CLI camelCase keys except for the Python-only MiniMax row. Use snake_case equivalents in the Python CLI. For AWS Bedrock, use a region-specific base URL such as `https://bedrock-runtime.us-west-2.amazonaws.com/openai/v1`; Bedrock Runtime does not provide the OpenAI-compatible `/models` route, so choose a model ID manually and use `providers doctor --probe` to check it. The Bedrock Mantle endpoint supports model listing. See [Amazon Bedrock endpoint and model-listing behavior](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-responses-api.html).

### Configure a Provider

```bash
# Set the provider
errpilot config set provider <provider-id>

# Set the API key (if required)
errpilot config set <provider>Key your-api-key

# Set the model
errpilot config set <provider>Model model-name
```

### Configure Provider Fallbacks

```bash
# Manual fallback chain (ordered)
errpilot config set providerFallbacks openai,anthropic,google

# Enable or disable automatic fallback expansion
errpilot config set providerAutoFallback true
errpilot config set providerAutoFallback false
```

For Python CLI config keys, use snake case equivalents: `provider_fallbacks` and `provider_auto_fallback`.

### Examples

**OpenAI:**
```bash
errpilot config set provider openai
errpilot config set openaiKey sk-proj-xxxxxxxxxxxx
errpilot config set openaiModel gpt-4.1-mini
```

**Anthropic:**
```bash
errpilot config set provider anthropic
errpilot config set anthropicKey sk-ant-xxxxxxxxxxxx
errpilot config set anthropicModel claude-sonnet-4-20250514
```

**Meta Llama API (official):**
```bash
errpilot config set provider meta-llama
errpilot config set llamaKey xxxxxxxxxxxx
errpilot config set llamaModel llama-4-scout-17b-16e-instruct
```

**Google (Gemini):**
```bash
errpilot config set provider google
errpilot config set googleKey xxxxxxxxxxxx
errpilot config set googleModel gemini-2.5-pro
```

**OpenAI-Compatible (Custom Endpoint):**
```bash
errpilot config set provider openai-compatible
errpilot config set openaiCompatibleKey your-api-key
errpilot config set openaiCompatibleModel your-model
```

---

## All Configuration Options

### Core Settings

| Key | Description | Default |
|-----|-------------|---------|
| `provider` | LLM provider to use | `ollama` |
| `model` | Generic model override | `""` |
| `providerFallbacks` / `provider_fallbacks` | Ordered fallback providers | `[]` |
| `providerAutoFallback` / `provider_auto_fallback` | Auto-append up to 3 other cloud providers that already have a key **and** model configured (local providers are never added automatically) | `true` |
| `theme` | Color theme | `neon` |

### Provider-Specific Settings

| Key | Description | Default |
|-----|-------------|---------|
| `ollamaHost` | Ollama server URL | `http://localhost:11434` |
| `ollamaModel` | Ollama model | `mistral` |
| `openaiKey` | OpenAI API key | `""` |
| `openaiModel` | OpenAI model | `gpt-4.1-mini` |
| `anthropicKey` | Anthropic API key | `""` |
| `anthropicModel` | Anthropic model | `""` |
| `googleKey` | Google API key | `""` |
| `googleModel` | Google model | `""` |
| `mistralKey` | Mistral API key | `""` |
| `mistralModel` | Mistral model | `""` |
| `alibabaKey` | Alibaba API key | `""` |
| `alibabaModel` | Alibaba model | `""` |
| `kimiKey` | Kimi API key | `""` |
| `kimiModel` | Kimi model | `""` |
| `minimax_key` | MiniMax API key (Python CLI only) | `""` |
| `minimax_model` | MiniMax model (Python CLI only) | `""` |
| `deepseekKey` | DeepSeek API key | `""` |
| `deepseekModel` | DeepSeek model | `""` |
| `zaiKey` | Z.ai API key | `""` |
| `zaiModel` | Z.ai model | `""` |
| `nvidiaKey` | NVIDIA API key | `""` |
| `nvidiaModel` | NVIDIA model | `""` |
| `llamaKey` | Meta Llama API key (official) | `""` |
| `llamaModel` | Meta Llama API model (official) | `""` |
| `metaModel` | Meta model (via NIM) | `""` |
| `nemotronModel` | Nemotron model (via NIM) | `""` |
| `openaiCompatibleKey` | OpenAI-compatible API key | `""` |
| `openaiCompatibleModel` | OpenAI-compatible model | `""` |
| `groqKey` | Groq API key | `""` |
| `groqModel` | Groq model | `""` |
| `togetherKey` | Together AI API key | `""` |
| `togetherModel` | Together AI model | `""` |
| `fireworksKey` | Fireworks AI API key | `""` |
| `fireworksModel` | Fireworks AI model | `""` |
| `deepinfraKey` | DeepInfra API key | `""` |
| `deepinfraModel` | DeepInfra model | `""` |
| `openrouterKey` | OpenRouter API key | `""` |
| `openrouterModel` | OpenRouter model | `""` |
| `cerebrasKey` | Cerebras API key | `""` |
| `cerebrasModel` | Cerebras model | `""` |
| `sambanovaKey` | SambaNova API key | `""` |
| `sambanovaModel` | SambaNova model | `""` |
| `azureKey` | Azure OpenAI API key | `""` |
| `azureModel` | Azure OpenAI model | `""` |
| `perplexityKey` | Perplexity API key | `""` |
| `perplexityModel` | Perplexity model | `""` |
| `ai21Key` | AI21 API key | `""` |
| `ai21Model` | AI21 model | `""` |
| `cohereKey` | Cohere API key | `""` |
| `cohereModel` | Cohere model | `""` |
| `huggingfaceKey` | Hugging Face token | `""` |
| `huggingfaceModel` | Hugging Face model | `""` |
| `bedrockKey` | AWS Bedrock bearer token | `""` |
| `bedrockModel` | AWS Bedrock model | `""` |
| `chutesKey` | Chutes API key | `""` |
| `chutesModel` | Chutes model | `""` |

### Behavior Settings

| Key | Description | Default |
|-----|-------------|---------|
| `cache` | Enable response caching | `true` |
| `cacheTtlHours` | Cache TTL in hours | `48` |
| `redact` | Enable secret redaction | `true` |
| `redactEmails` | Redact email addresses | `false` |
| `customThemes` | Custom theme definitions | `{}` |
| `customThemesOnly` | Use only custom themes | `false` |
| `requestTimeout` | Provider request timeout (seconds) | `30` |
| `requestRetries` | Provider retry count | `1` |
| `retryBackoff` | Retry backoff base seconds | `0.4` |
| `telemetry` | Enable anonymous telemetry (opt-in) | `false` |
| `telemetryEndpoint` | Telemetry endpoint URL | `""` |

---

## Environment Variables

You can use environment variables instead of storing API keys:

| Environment Variable | Provider |
|---------------------|----------|
| `OPENAI_API_KEY` | OpenAI |
| `ANTHROPIC_API_KEY` | Anthropic |
| `GOOGLE_API_KEY` | Google |
| `MISTRAL_API_KEY` | Mistral |
| `DASHSCOPE_API_KEY` | Alibaba |
| `MOONSHOT_API_KEY` | Kimi |
| `MINIMAX_API_KEY` | MiniMax (Python CLI only) |
| `DEEPSEEK_API_KEY` | DeepSeek |
| `ZAI_API_KEY` | Z.ai |
| `LLAMA_API_KEY` | Meta Llama API (official) |
| `NVIDIA_API_KEY` | NVIDIA NIM / Meta (via NIM) / Nemotron |
| `GROQ_API_KEY` | Groq |
| `TOGETHER_API_KEY` | Together AI |
| `FIREWORKS_API_KEY` | Fireworks AI |
| `DEEPINFRA_API_KEY` | DeepInfra |
| `OPENROUTER_API_KEY` | OpenRouter |
| `CEREBRAS_API_KEY` | Cerebras |
| `SAMBANOVA_API_KEY` | SambaNova |
| `AZURE_OPENAI_API_KEY` | Azure OpenAI |
| `PERPLEXITY_API_KEY` | Perplexity |
| `AI21_API_KEY` | AI21 |
| `COHERE_API_KEY` | Cohere |
| `HF_TOKEN` | Hugging Face Inference |
| `AWS_BEARER_TOKEN_BEDROCK` | AWS Bedrock |
| `CHUTES_API_KEY` | Chutes.ai |
| `ERRPILOT_API_KEY` | OpenAI-Compatible |
| `ERRPILOT_TELEMETRY` | Enable telemetry (`1` to enable) |
| `ERRPILOT_TELEMETRY_URL` | Telemetry endpoint URL |

### Usage

```bash
# Set environment variable
export OPENAI_API_KEY=sk-your-key-here

# ErrPilot will use it automatically
errpilot "TypeError: x is not a function"
```

---

## Configuration File Location

ErrPilot stores configuration in a platform-specific location:

| Platform | Location |
|----------|----------|
| macOS | `~/Library/Application Support/errpilot/config` |
| Linux | `~/.config/errpilot/config` |
| Windows | `%APPDATA%\errpilot\config` |

**Python CLI note:** Python stores config as TOML with snake_case keys (e.g., `openai_key`, `request_timeout`). Use the same keys via `errpilot config set <key> <value>`.

---

## Command-Line Overrides

All configuration can be overridden via command-line flags:

```bash
# Override provider
errpilot --provider openai "error"

# Override model
errpilot --model gpt-4.1-mini "error"

# Override API key
errpilot --api-key sk-... "error"

# Override base URL
errpilot --base-url https://api.example.com/v1 "error"

# Disable cache
errpilot --no-cache "error"

# Set cache TTL
errpilot --cache-ttl 6 "error"

# Disable redaction
errpilot --no-redact "error"

# Set theme
errpilot --theme ocean "error"
```

See [CLI Reference](cli-reference.md) for all available flags.

---

## Tips

### Use Environment Variables for CI

In GitHub Actions or other CI environments, use environment variables:

```yaml
env:
  OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

### Switch Providers Quickly

Use command-line flags to temporarily switch providers:

```bash
# Use Ollama for quick local test
errpilot "error"

# Use OpenAI for better analysis
errpilot --provider openai --model gpt-4.1-mini "error"
```

### Check Provider Status

```bash
# List all providers
errpilot providers

# Check connectivity
errpilot providers doctor

# Check specific provider
errpilot providers doctor --provider openai
```

---

## Troubleshooting

### Provider Not Working

1. Check provider is set: `errpilot config get provider`
2. Check API key: `errpilot config get <provider>Key`
3. Run diagnostics: `errpilot providers doctor`

### Model Not Found

1. Check model is set: `errpilot config get <provider>Model`
2. List available models: `errpilot providers doctor --all-models`

### Reset Everything

```bash
errpilot config reset
```

---

## Next Steps

- [Provider Setup Guide](guides/provider-setup.md) — Detailed provider configuration
- [CLI Reference](cli-reference.md) — All command-line options
- [Getting Started](getting-started.md) — Installation and quick start

---

<div align="center">

**Configured and ready?** [Explore the CLI Reference](cli-reference.md) 🚀

</div>
