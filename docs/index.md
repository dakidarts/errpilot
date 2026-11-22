# ErrPilot Documentation

**Your Self-healing runtime incident responder.**

ErrPilot is a fast CLI that turns cryptic compiler/runtime errors into clear explanations with concrete fixes. It runs locally with Ollama or across best-in-class cloud providers — and it's built for CI, batch logs, and real-world debugging.

---

## 🚀 Quick Start

```bash
# Install
npm install -g errpilot
pip install errpilot

# Pipe an error
python app.py 2>&1 | errpilot

# Run a command
errpilot run npm test

# Fix mode from a log
errpilot fix error.log
```

---

## 📚 Documentation

### Getting Started

| Guide | Description |
|-------|-------------|
| [Getting Started](getting-started.md) | Installation and first steps |
| [Configuration](configuration.md) | Complete configuration reference |
| [CLI Reference](cli-reference.md) | Full command-line options |
| [Python CLI](python-cli.md) | Python-specific install + usage |

### VS Code Extension

| Guide | Description |
|-------|-------------|
| [VS Code Overview](../extensions/vscode/docs/index.md) | Extension overview and quick start |
| [VS Code Installation](../extensions/vscode/docs/installation.md) | Install and set up the extension |
| [VS Code Commands](../extensions/vscode/docs/commands.md) | Complete command reference |
| [VS Code Configuration](../extensions/vscode/docs/configuration.md) | Configure extension settings |
| [VS Code Features](../extensions/vscode/docs/features.md) | Explore all features |
| [VS Code Development](../extensions/vscode/docs/development.md) | Build and develop the extension |

### Commands

#### Core Commands

| Command | Description |
|---------|-------------|
| [`errpilot`](commands/analyze.md) | Analyze an error message |
| [`errpilot run`](commands/run.md) | Execute a command and analyze errors |
| [`errpilot fix`](commands/fix.md) | Generate patches and diffs from error logs |
| [`errpilot heal`](commands/heal.md) | Self-healing patch loops with validation |
| [`errpilot pilot`](commands/pilot.md) | Runtime ingestion + grouping for production-style failures |
| [`errpilot attach`](commands/attach.md) | Auto-attach to a running process and stream analyzed incidents |
| [`errpilot tail`](commands/tail.md) | View recent runtime events from pilot store |
| [`errpilot timeline`](commands/timeline.md) | Build incident timelines with spikes and deploy hints |
| [`errpilot share`](commands/share.md) | Export redacted incident reports for teams |
| [`errpilot explain`](commands/explain.md) | Explain last runtime event with actionable fixes |
| [`errpilot batch`](commands/batch.md) | Analyze multiple error logs |
| [`errpilot check`](commands/check.md) | CI guardrails for logs |
| [`errpilot ci-check`](commands/ci-check.md) | Runtime-aware CI checks with recurring-pattern detection |

#### Intelligence Commands

| Command | Description |
|---------|-------------|
| [`errpilot mcp`](commands/mcp.md) | Manage MCP server integration |
| [`errpilot rag`](commands/rag.md) | Build and query RAG index |
| [`errpilot incident`](commands/incident.md) | Analyze incident payloads |
| [`errpilot patch`](commands/patch.md) | Preview incident patches with risk + rollback guidance |
| [`errpilot memory`](commands/memory.md) | Team knowledge memory |
| [`errpilot intel`](commands/intel.md) | Runtime intelligence snapshots from pilot + memory |
| [`errpilot skills`](commands/skills.md) | Discover configured skills |
| [`errpilot eval`](commands/eval.md) | Run regression benchmarks |

#### Management Commands

| Command | Description |
|---------|-------------|
| [`errpilot config`](commands/config.md) | Manage configuration |
| [`errpilot providers`](commands/providers.md) | List and diagnose providers |
| [`errpilot themes`](commands/themes.md) | Manage color themes |
| [`errpilot plugins`](commands/plugins.md) | List language plugins |
| [`errpilot plugins-stats`](commands/plugins-stats.md) | Inspect plugin runtime observability history |
| [`errpilot rollback`](commands/rollback.md) | Inspect rollback extraction/snapshot/restore observability history |
| [`errpilot prompts`](commands/prompts.md) | Manage prompt templates |
| [`errpilot cache`](commands/cache.md) | Manage response cache |
| [`errpilot cache-stats`](commands/cache-stats.md) | Inspect cache observability history |
| [`errpilot batch-stats`](commands/batch-stats.md) | Inspect batch extraction observability history |
| [`errpilot incident-stats`](commands/incident-stats.md) | Inspect incident observability history |
| [`errpilot summary`](commands/summary.md) | Inspect batch summary observability history |
| [`errpilot telemetry`](commands/telemetry.md) | Inspect telemetry observability history |
| [`errpilot confidence`](commands/confidence.md) | Inspect confidence calibration observability history |
| [`errpilot triage`](commands/triage.md) | Inspect triage observability history |
| [`errpilot context`](commands/context.md) | Inspect context builder history |
| [`errpilot redact`](commands/redact.md) | Inspect redaction observability history |
| [`errpilot diagnose`](commands/diagnose.md) | Run diagnostics |

### Guides

| Guide | Description |
|-------|-------------|
| [Provider Setup](guides/provider-setup.md) | Detailed setup for all providers |
| [CI Integration](guides/ci-integration.md) | GitHub Actions and CI workflows |
| [Fix Mode Workflow](guides/fix-mode.md) | Complete fix mode guide |
| [Runtime Monitoring](guides/runtime-monitoring.md) | Production-style monitoring and incident workflows |
| [Eval Best Practices](guides/eval-best-practices.md) | Build reliable eval corpora and quality gates |
| [Plugins](guides/plugins.md) | Plugin system overview |

### Contributing

| Guide | Description |
|-------|-------------|
| [Contributing](../CONTRIBUTING.md) | How to contribute to ErrPilot |

---

## ✨ Key Features

- 🧠 **Plain-English explanations** — No more deciphering cryptic errors
- 💡 **Actionable fixes** — With real code suggestions
- 🧭 **Unified help UX** — Themed rounded `-h` help with curated nested command guidance (Node + Python parity)
- ⚡ **Fix Mode** — Patch + diff straight from error logs
- 🧪 **CI-ready** — CI-native annotations (GitHub/GitLab/Azure/TeamCity/generic) + JSON output
- 🗂 **Batch mode** — Analyze many logs at once
- 📁 **Context-aware mode** — Add files or a project root with `--context`
- ✅ **Confidence fallback** — Low-confidence tips + Stack Overflow search hints
- 🧭 **Quickstart** — Self-diagnostic + sample analysis with `--quickstart`
- 🌍 **Multi-provider** — Ollama, OpenAI, Anthropic, Google, Mistral, DeepSeek, and more
- 🧩 **Plugin system** — Extend language intelligence easily
- 🧬 **Prompt registry** — Community templates in `/prompts` (auto-indexed to `.errpilot-prompt-index.json`)
- 🧼 **Secret redaction** — Scrubs tokens before sending to LLMs
- 🧠 **Smart cache** — Faster repeat error analysis
- 🛰️ **Opt-in telemetry** — Anonymous error stats to guide plugin development
- 📊 **Usage stats** — Provider + model, tokens, cache savings, and local tok/s

---

## 🔌 Supported Providers

| Provider | Provider ID | Local/Cloud |
|----------|-------------|-------------|
| Ollama | `ollama` | Local |
| LM Studio | `lmstudio` | Local |
| OpenAI | `openai` | Cloud |
| Anthropic | `anthropic` | Cloud |
| Google (Gemini) | `google` | Cloud |
| Mistral | `mistral` | Cloud |
| Alibaba/Qwen | `alibaba` | Cloud |
| Kimi (Moonshot) | `kimi` | Cloud |
| DeepSeek | `deepseek` | Cloud |
| xAI (Grok) | `xai` | Cloud |
| Z.ai/GLM | `zai` | Cloud |
| NVIDIA (NIM) | `nvidia` | Cloud |
| Meta Llama API (official) | `meta-llama` | Cloud |
| Meta (via NIM) | `meta` | Cloud |
| Nemotron (via NIM) | `nemotron` | Cloud |
| OpenAI-Compatible | `openai-compatible` | Cloud/Self-hosted |
| Groq (LPU inference) | `groq` | Cloud |
| Together AI | `together` | Cloud |
| Fireworks AI | `fireworks` | Cloud |
| DeepInfra | `deepinfra` | Cloud |
| OpenRouter | `openrouter` | Cloud |
| Cerebras | `cerebras` | Cloud |
| SambaNova | `sambanova` | Cloud |
| Azure OpenAI | `azure` | Cloud |
| Perplexity (Sonar) | `perplexity` | Cloud |
| AI21 Labs (Jamba) | `ai21` | Cloud |
| Cohere | `cohere` | Cloud |
| Hugging Face Inference | `huggingface` | Cloud |
| AWS Bedrock | `bedrock` | Cloud |
| Chutes.ai | `chutes` | Cloud |

The Python CLI also supports MiniMax (`minimax`).

See [Provider Setup](guides/provider-setup.md) for detailed configuration.

---

## 🧩 Built-In Plugins

ErrPilot includes plugins for enhanced error analysis:

| Plugin | Language |
|--------|----------|
| 🐍 Python | Python |
| 🟨 JavaScript | JS/Node.js |
| 🦀 Rust | Rust |
| 🐹 Go | Go |
| 🐘 PHP | PHP |
| ♯ C# | C#/.NET |
| 🧱 C | C |
| 🧩 C++ | C++ |
| 💎 Ruby | Ruby |
| ☕ Java | Java |
| 🎯 Dart/Flutter | Dart |
| 🧠 Kotlin | Kotlin |
| 🍎 Swift | Swift |

---

## 📦 Installation

```bash
npm install -g errpilot
```

```bash
pip install errpilot
```

See [Getting Started](getting-started.md) for detailed installation instructions.

---

## 🔗 Links

- [GitHub Repository](https://github.com/dakidarts/errpilot)
- [npm Package](https://www.npmjs.com/package/errpilot)
- [ErrPilot CI Example](https://github.com/dakidarts/errpilot/actions/workflows/errpilot-ci.yml)

---

<div align="center">

**Stop guessing. Start fixing.** 🚀

</div>
