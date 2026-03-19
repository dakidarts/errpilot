# rag

Build and query local lexical RAG index for code/docs/runbooks.

## Usage

```bash
errpilot rag build --path docs README.md
errpilot rag query "TypeError cannot read property"
errpilot rag stats
```

## Subcommands

- `build`: scan files and write `.errpilot/rag-index.json`.
- `query`: retrieve top contextual chunks.
- `stats`: show index metadata.
