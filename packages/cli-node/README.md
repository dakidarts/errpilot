# errpilot

Your self-healing runtime incident responder. ErrPilot turns raw errors into
plain-English explanations and concrete fixes, locally (Ollama / LM Studio) or
with a cloud provider.

## Install

```bash
npm install -g errpilot
```

## Usage

```bash
# Pipe an error
python app.py 2>&1 | errpilot

# Analyze an error string
errpilot "TypeError: x is not a function"

# Run a command and analyze failures
errpilot run npm test

# Generate a patch from a log
errpilot fix error.log

# Environment self-check
errpilot --quickstart
```

Configure a provider:

```bash
errpilot config set provider openai
errpilot config set openaiKey sk-...
errpilot config set openaiModel gpt-4.1-mini
```

Run `errpilot --help` for the full command reference, or see the
[project documentation](https://github.com/dakidarts/errpilot#readme).

## License

MIT © ErrPilot Contributors
