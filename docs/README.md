# ErrPilot Documentation

**Your Self-healing runtime incident responder.**

This is the main documentation for ErrPilot — a fast CLI that turns cryptic compiler/runtime errors into clear explanations with concrete fixes.

---

## 📚 Documentation Index

For the full documentation with navigation, see **[index.md](index.md)**.

---

## Quick Links

### Getting Started

| Document | Description |
|----------|-------------|
| [Getting Started](getting-started.md) | Installation and first steps |
| [Configuration](configuration.md) | Complete configuration reference |
| [CLI Reference](cli-reference.md) | Full command-line options |
| [Python CLI](python-cli.md) | Python install + usage |

### Commands

| Document | Description |
|----------|-------------|
| [`errpilot`](commands/analyze.md) | Analyze an error message |
| [`errpilot run`](commands/run.md) | Execute a command and analyze errors |
| [`errpilot fix`](commands/fix.md) | Generate patches and diffs from error logs |
| [`errpilot config`](commands/config.md) | Manage configuration |
| [`errpilot providers`](commands/providers.md) | List and diagnose providers |
| [`errpilot themes`](commands/themes.md) | Manage color themes |
| [`errpilot batch`](commands/batch.md) | Analyze multiple error logs |
| [`errpilot check`](commands/check.md) | CI guardrails for logs |
| [`errpilot ci-check`](commands/ci-check.md) | Runtime-aware CI checks + known-pattern detection |
| [`errpilot pilot`](commands/pilot.md) | Runtime ingestion and grouped failure tracking |
| [`errpilot tail`](commands/tail.md) | View recent pilot runtime events |
| [`errpilot explain`](commands/explain.md) | Explain latest runtime error with fix guidance |
| [`errpilot plugins`](commands/plugins.md) | List language plugins |
| [`errpilot prompts`](commands/prompts.md) | Manage prompt templates |
| [`errpilot cache`](commands/cache.md) | Manage response cache |
| [`errpilot diagnose`](commands/diagnose.md) | Run diagnostics |

### Guides

| Document | Description |
|----------|-------------|
| [Provider Setup](guides/provider-setup.md) | Detailed setup for all providers |
| [CI Integration](guides/ci-integration.md) | GitHub Actions and CI workflows |
| [Fix Mode Workflow](guides/fix-mode.md) | Complete fix mode guide |
| [Plugins](guides/plugins.md) | Plugin system overview |

### Contributing

| Document | Description |
|----------|-------------|
| [Contributing](contributing.md) | How to contribute to ErrPilot |

---

## Quick Start

```bash
# Install
npm install -g errpilot
pip install errpilot

# Analyze an error
errpilot "TypeError: unsupported operand type(s)"

# Pipe from command
python app.py 2>&1 | errpilot

# Run and analyze
errpilot run npm test

# Generate fix
errpilot fix error.log
```

---

## Features

- 🧠 **Plain-English explanations** — No more deciphering cryptic errors
- 💡 **Actionable fixes** — With real code suggestions
- ⚡ **Fix Mode** — Patch + diff straight from error logs
- 🧪 **CI-ready** — CI-native annotations (GitHub/GitLab/Azure/TeamCity/generic) + JSON output
- 🗂 **Batch mode** — Analyze many logs at once
- 📁 **Context-aware mode** — Add files or a project root with `--context`
- ✅ **Confidence fallback** — Low-confidence tips + Stack Overflow search hints
- 🧭 **Quickstart** — Self-diagnostic + sample analysis with `--quickstart`
- 🌍 **Multi-provider** — Ollama, OpenAI, Anthropic, Google, and more
- 🧩 **Plugin system** — Extend language intelligence easily
- 🧬 **Prompt registry** — Community templates in `/prompts` (auto-indexed to `.errpilot-prompt-index.json`)
- 🧼 **Secret redaction** — Scrubs tokens before sending to LLMs
- 🧠 **Smart cache** — Faster repeat error analysis
- 🛰️ **Opt-in telemetry** — Anonymous error stats to guide plugin development
- 📊 **Usage stats** — Provider + model, tokens, cache savings, and local tok/s

---

## Supported Providers

| Provider | Type |
|----------|------|
| Ollama | Local |
| LM Studio | Local |
| OpenAI | Cloud |
| Anthropic | Cloud |
| Google (Gemini) | Cloud |
| Mistral | Cloud |
| Alibaba/Qwen | Cloud |
| Kimi (Moonshot) | Cloud |
| DeepSeek | Cloud |
| xAI (Grok) | Cloud |
| Z.ai/GLM | Cloud |
| NVIDIA (NIM) | Cloud |
| Meta Llama API (official) | Cloud |
| Meta (via NIM) | Cloud |
| Nemotron (via NIM) | Cloud |
| OpenAI-Compatible | Custom |
| Groq (LPU inference) | Cloud |
| Together AI | Cloud |
| Fireworks AI | Cloud |
| DeepInfra | Cloud |
| OpenRouter | Cloud |
| Cerebras | Cloud |
| SambaNova | Cloud |
| Azure OpenAI | Cloud |
| Perplexity (Sonar) | Cloud |
| AI21 Labs (Jamba) | Cloud |
| Cohere | Cloud |
| Hugging Face Inference | Cloud |
| AWS Bedrock | Cloud |
| Chutes.ai | Cloud |

The Python CLI also supports MiniMax (`minimax`).

See [Provider Setup](guides/provider-setup.md) for detailed configuration.

---

## Documentation Structure

```
docs/
├── index.md              # Main documentation landing page
├── getting-started.md    # Installation and quick start
├── configuration.md      # Configuration reference
├── cli-reference.md      # CLI options reference
├── contributing.md       # Contributing guide
├── commands/
│   ├── analyze.md        # Main error analysis command
│   ├── run.md            # Run command
│   ├── fix.md            # Fix command
│   ├── config.md         # Config command
│   ├── providers.md      # Providers command
│   ├── themes.md         # Themes command
│   ├── batch.md          # Batch command
│   ├── plugins.md        # Plugins command
│   ├── cache.md          # Cache command
│   └── diagnose.md       # Diagnose command
└── guides/
    ├── provider-setup.md # Provider setup guide
    ├── ci-integration.md # CI/CD integration
    └── fix-mode.md       # Fix mode workflow
```

---

## External Links

- [GitHub Repository](https://github.com/dakidarts/errpilot)
- [npm Package](https://www.npmjs.com/package/errpilot)
- [ErrPilot CI Example](https://github.com/dakidarts/errpilot/actions/workflows/errpilot-ci.yml)

---

## License

MIT © [ErrPilot Contributors](../LICENSE)

---

<div align="center">

**Stop guessing. Start fixing.** 🚀

[Get Started](getting-started.md) | [CLI Reference](cli-reference.md) | [Contributing](contributing.md)

</div>
