# `errpilot rag` — RAG Index Management

**Build and query local lexical RAG (Retrieval-Augmented Generation) index for codebase-aware analysis.**

---

## Synopsis

```bash
errpilot rag build --path docs README.md
errpilot rag query "TypeError cannot read property"
errpilot rag stats
```

---

## Description

The `rag` command manages a local lexical index that provides:

- **Codebase context** — Retrieve relevant code snippets during analysis
- **Documentation lookup** — Find relevant docs and runbooks
- **Citation injection** — Add sourced context to LLM prompts
- **Team knowledge** — Index internal patterns and conventions

RAG uses TF-IDF (Term Frequency - Inverse Document Frequency) scoring to find the most relevant chunks for any query.

---

## Subcommands

### `errpilot rag build`

Scan files and build the RAG index.

```bash
# Build index with default paths
errpilot rag build

# Build with specific paths
errpilot rag build --path docs README.md src/

# Build with custom root
errpilot rag build --root /path/to/project

# Build with max files limit
errpilot rag build --max-files 1000
```

**Default indexed paths:**
- `docs/` — Documentation folder
- `README.md` — Project readme
- `runbooks/` — Operational runbooks
- Source files (`.js`, `.ts`, `.py`, `.go`, `.rs`, etc.)

**Excluded directories:**
- `node_modules/`
- `.git/`
- `dist/`, `build/`
- `.venv/`, `venv/`
- `__pycache__/`

---

### `errpilot rag query`

Query the RAG index for relevant chunks.

```bash
# Query for error context
errpilot rag query "TypeError cannot read property undefined"

# Query with more results
errpilot rag query "null check pattern" --top-k 8

# Query with JSON output
errpilot rag query "error handling" --json
```

**Example Output:**
```
  🔍 RAG Query Results
  ─────────────────────────────────────
  Query: "TypeError cannot read property undefined"
  Hits: 4
  
  1. src/utils.js:12 (score: 0.8234)
     function handleNullCheck(value) {
       if (value === null || value === undefined) {
         throw new TypeError("Value cannot be null or undefined");
       }
     }
  
  2. docs/error-handling.md:45 (score: 0.6521)
     ## TypeError Handling
     Always check for null/undefined before accessing properties.
     Use optional chaining (?.) when appropriate.
  
  3. src/api/handler.js:89 (score: 0.5432)
     const validateInput = (input) => {
       if (!input) {
         throw new TypeError("Input is required");
       }
     }
  
  4. tests/utils.test.js:23 (score: 0.4123)
     test('handles null input', () => {
       expect(() => handleNullCheck(null))
         .toThrow(TypeError);
     });
```

---

### `errpilot rag stats`

Show index statistics.

```bash
errpilot rag stats
errpilot rag stats --json
```

**Example Output:**
```
  📊 RAG Index Statistics
  ─────────────────────────────────────
  Index status: Built
  Generated at: 2025-03-19T10:30:00.000Z
  Root directory: /path/to/project
  Files indexed: 127
  Chunks indexed: 1,543
  Index size: 2.4 MB
```

---

## Options

### Build Options

| Option | Description | Default |
|--------|-------------|---------|
| `--path <path...>` | Paths to index | `docs`, `README.md`, `runbooks` |
| `--root <path>` | Root directory | Current dir |
| `--max-files <n>` | Maximum files to index | `500` |
| `--json` | Output structured JSON | Disabled |

### Query Options

| Option | Description | Default |
|--------|-------------|---------|
| `--top-k <n>` | Number of results to return | `4` |
| `--root <path>` | Root directory for index | Current dir |
| `--json` | Output structured JSON | Disabled |

### Stats Options

| Option | Description | Default |
|--------|-------------|---------|
| `--root <path>` | Root directory for index | Current dir |
| `--json` | Output structured JSON | Disabled |

---

## How RAG Works

### Indexing Process

```
┌─────────────────────────────────────────────────────────┐
│  Build Index                                            │
│  1. Walk directory tree                                 │
│  2. Filter by extension (.md, .ts, .js, .py, etc.)      │
│  3. Split files into chunks (1200 chars each)           │
│  4. Tokenize each chunk                                 │
│  5. Calculate term frequencies                          │
│  6. Compute document frequencies                        │
│  7. Write index to .errpilot/rag-index.json             │
└─────────────────────────────────────────────────────────┘
```

### Query Process

```
┌─────────────────────────────────────────────────────────┐
│  Query Index                                            │
│  1. Tokenize query                                      │
│  2. For each chunk:                                     │
│     a. Calculate TF-IDF score                           │
│     b. Score = sum(tf * idf) for matching terms         │
│  3. Sort by score (descending)                          │
│  4. Return top-k results                                │
└─────────────────────────────────────────────────────────┘
```

### TF-IDF Scoring

**Term Frequency (TF):**
```
TF(term, chunk) = count(term in chunk) / total_terms_in_chunk
```

**Inverse Document Frequency (IDF):**
```
IDF(term) = log((total_chunks + 1) / (chunks_with_term + 1)) + 1
```

**Final Score:**
```
Score = sum(TF(term, chunk) * IDF(term)) for all query terms
```

---

## Index Structure

The index is stored at `.errpilot/rag-index.json`:

```json
{
  "version": 1,
  "generatedAt": "2025-03-19T10:30:00.000Z",
  "rootDir": "/path/to/project",
  "filesIndexed": 127,
  "chunksIndexed": 1543,
  "documentFreq": {
    "error": 45,
    "null": 32,
    "undefined": 28,
    "check": 21
  },
  "chunks": [
    {
      "filePath": "src/utils.js",
      "startLine": 12,
      "endLine": 18,
      "text": "function handleNullCheck(value) {...}",
      "terms": {
        "null": 3,
        "undefined": 2,
        "check": 1
      },
      "len": 156
    }
  ]
}
```

---

## Examples

### Build Index for Documentation

```bash
# Index only documentation
errpilot rag build --path docs/ README.md runbooks/

# Verify index
errpilot rag stats
```

---

### Query for Error Context

```bash
# Find relevant code for error
errpilot rag query "TypeError undefined property"

# Use in analysis (automatic when index exists)
errpilot analyze "TypeError: Cannot read property 'x' of undefined"
```

---

### Query for Pattern Search

```bash
# Find error handling patterns
errpilot rag query "try catch error handling"

# Find null check patterns
errpilot rag query "null check validation" --top-k 8
```

---

### Rebuild Index After Changes

```bash
# After adding new docs or code
errpilot rag build

# Verify updated stats
errpilot rag stats
```

---

## Context Injection

When a RAG index exists, context is automatically injected during analysis:

```
Codebase context (RAG citations):
- [src/utils.js:12] score=0.8234
  function handleNullCheck(value) {
    if (value === null || value === undefined) {
      throw new TypeError("Value cannot be null or undefined");
    }
  }

- [docs/error-handling.md:45] score=0.6521
  ## TypeError Handling
  Always check for null/undefined before accessing properties.
  Use optional chaining (?.) when appropriate.
```

---

## Supported File Types

### Documentation

| Extension | Description |
|-----------|-------------|
| `.md` | Markdown |
| `.txt` | Plain text |
| `.rst` | reStructuredText |
| `.adoc` | AsciiDoc |

### Source Code

| Extension | Language |
|-----------|----------|
| `.js`, `.jsx` | JavaScript |
| `.ts`, `.tsx` | TypeScript |
| `.py` | Python |
| `.go` | Go |
| `.rs` | Rust |
| `.java` | Java |
| `.kt` | Kotlin |
| `.swift` | Swift |
| `.php` | PHP |
| `.rb` | Ruby |
| `.c`, `.h` | C |
| `.cpp`, `.hpp` | C++ |

### Configuration

| Extension | Description |
|-----------|-------------|
| `.json` | JSON |
| `.yaml`, `.yml` | YAML |
| `.toml` | TOML |
| `.ini` | INI |

---

## Configuration Options

### CLI Flags

| Flag | Description |
|------|-------------|
| `--rag-enabled` | Enable/disable RAG for this run |
| `--rag-top-k` | Number of chunks to retrieve |
| `--rag-max-chars` | Max context characters |

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `ragEnabled` | Enable RAG integration | `true` |
| `ragTopK` | Default top-k results | `4` |
| `ragMaxChars` | Max context size | `3500` |

---

## Best Practices

### Index Coverage

**Include:**
- Documentation folders
- Runbooks and playbooks
- Key source files
- Test files with patterns
- Configuration examples

**Exclude:**
- Generated files
- Large dependencies
- Binary files
- Build artifacts

---

### Index Maintenance

**Rebuild index when:**
- Adding new documentation
- Modifying key source files
- After major refactors
- Before important analysis sessions

**Schedule:**
```bash
# Add to CI/CD pipeline
errpilot rag build

# Or use git hook
# .git/hooks/post-merge
errpilot rag build --path docs/ src/
```

---

### Query Optimization

**Good queries:**
- Specific error messages
- Pattern descriptions
- Function/feature names
- Error type + context

**Examples:**
```
✓ "TypeError undefined property access"
✓ "null check validation pattern"
✓ "API error handling middleware"
✗ "error" (too broad)
✗ "fix bug" (too vague)
```

---

## Integration Patterns

### CI/CD Pipeline

```yaml
# .github/workflows/rag-index.yml
jobs:
  update-index:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Update RAG Index
        run: |
          npm install -g errpilot
          errpilot rag build --path docs/ src/
          
      - name: Commit Index
        run: |
          git add .errpilot/rag-index.json
          git commit -m "chore: update RAG index" || true
          git push
```

---

### Pre-commit Hook

```bash
#!/bin/bash
# .git/hooks/pre-commit

# Rebuild RAG index if docs changed
if git diff --cached --name-only | grep -qE '^(docs/|README|runbooks/)'; then
  echo "Updating RAG index..."
  errpilot rag build --path docs/ README.md runbooks/
  git add .errpilot/rag-index.json
fi
```

---

### Development Workflow

```bash
# Morning routine
errpilot rag build

# Query before analysis
errpilot rag query "authentication error"

# Run analysis with RAG context
errpilot analyze "AuthError: Invalid token"
```

---

## Troubleshooting

### Index Not Found

**Problem:** Query returns "index_not_found".

**Solutions:**
1. Build the index: `errpilot rag build`
2. Check index exists: `ls -la .errpilot/rag-index.json`
3. Verify root directory is correct

---

### No Results

**Problem:** Query returns no hits.

**Solutions:**
1. Check index has content: `errpilot rag stats`
2. Try broader query terms
3. Rebuild index with more paths
4. Increase `--top-k` value

---

### Slow Queries

**Problem:** Queries take too long.

**Solutions:**
1. Reduce indexed files: `--max-files 200`
2. Reduce top-k: `--top-k 2`
3. Rebuild index with smaller chunks

---

### Index Too Large

**Problem:** Index file is very large.

**Solutions:**
1. Reduce max files: `--max-files 300`
2. Exclude large directories
3. Filter by specific extensions
4. Split into multiple indexes

---

## VS Code Extension

The VS Code extension automatically:

1. **Builds index** — On workspace open (if enabled)
2. **Queries index** — During analysis
3. **Shows citations** — In analysis results panel

### Settings

```json
{
  "errpilot.ragEnabled": true,
  "errpilot.ragTopK": 4,
  "errpilot.ragMaxChars": 3500,
  "errpilot.ragAutoBuild": true
}
```

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot analyze`](analyze.md) | Analyze with RAG context |
| [`errpilot fix`](fix.md) | Fix with RAG context |
| [`errpilot mcp`](mcp.md) | MCP for external context |
| [`errpilot memory`](memory.md) | Team memory for fix history |

---

## Next Steps

- [Analyze Command](analyze.md) — Use RAG during analysis
- [Fix Command](fix.md) — Use RAG for fix generation
- [MCP Command](mcp.md) — External tool integration

---

<div align="center">

**Ready for codebase-aware analysis?** [Build your first index](#examples) 🚀

</div>
