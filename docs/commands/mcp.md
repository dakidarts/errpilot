# `errpilot mcp` — MCP Server Management

**Manage Model Context Protocol (MCP) servers for enhanced context and tool calling.**

---

## Synopsis

```bash
errpilot mcp list
errpilot mcp add <name> <command> [args...]
errpilot mcp probe <name>
errpilot mcp remove <name>
```

---

## Description

The `mcp` command manages MCP server integrations that provide:

- **External tool access** — Call specialized tools during analysis
- **Enhanced context** — Query documentation, codebases, runbooks
- **Knowledge retrieval** — Access domain-specific knowledge bases

MCP servers are invoked during `analyze` and `fix` commands to enrich the context provided to the LLM.

---

## Subcommands

### `errpilot mcp list`

List all configured MCP servers.

```bash
errpilot mcp list
errpilot mcp list --json
```

**Example Output:**
```
  🔌 MCP Servers
  ────────────────────
  filesystem — enabled
    Command: npx -y @modelcontextprotocol/server-filesystem
    Tools: read_file, search_files, list_directory
  
  knowledge — enabled
    Command: npx -y @modelcontextprotocol/server-knowledge
    Tools: search_knowledge, get_documentation
```

---

### `errpilot mcp add`

Add or update an MCP server configuration.

```bash
# Add filesystem server
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem

# Add with custom arguments
errpilot mcp add my-server node ./mcp-server.js --port 3000

# Add with environment variables
errpilot mcp add api-server npx -y @mcp/api-server --api-key $API_KEY
```

**Syntax:**
```bash
errpilot mcp add <name> <command> [args...]
```

| Argument | Description |
|----------|-------------|
| `name` | Unique server identifier |
| `command` | Command to execute (e.g., `npx`, `node`, `python`) |
| `args...` | Space-separated arguments |

---

### `errpilot mcp probe`

Test connectivity and tool availability for an MCP server.

```bash
# Probe specific server
errpilot mcp probe filesystem

# Probe with custom query
errpilot mcp probe knowledge --query "API documentation"

# Probe with timeout
errpilot mcp probe filesystem --timeout 5000
```

**Example Output:**
```
  🩺 MCP Probe: filesystem
  ─────────────────────────
  Status: OK
  Server: filesystem
  Tool used: search_files
  Response time: 234ms
  
  Tools available:
  - read_file
  - search_files
  - list_directory
  - get_file_info
```

---

### `errpilot mcp remove`

Remove an MCP server configuration.

```bash
errpilot mcp remove filesystem
errpilot mcp remove knowledge
```

---

## Options

### Global Options

| Option | Description | Default |
|--------|-------------|---------|
| `--json` | Output structured JSON | Disabled |
| `--debug` | Show debug metadata | Disabled |

### Probe Options

| Option | Description | Default |
|--------|-------------|---------|
| `--query <text>` | Custom query for probe | "MCP health check" |
| `--timeout <ms>` | Request timeout in ms | `3500` |

---

## MCP Server Configuration

### Configuration File

MCP servers are stored in `.errpilot/mcp-config.json`:

```json
{
  "mcpServers": [
    {
      "id": "filesystem",
      "name": "Filesystem Server",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem"],
      "env": {},
      "cwd": "/path/to/repo",
      "tool": "search_files",
      "enabled": true
    }
  ]
}
```

### Configuration Fields

| Field | Description | Required |
|-------|-------------|----------|
| `id` | Unique server identifier | Yes |
| `name` | Human-readable name | Yes |
| `command` | Command to execute | Yes |
| `args` | Command arguments | No |
| `env` | Environment variables | No |
| `cwd` | Working directory | No |
| `tool` | Preferred tool name | No |
| `enabled` | Enable/disable server | No (default: true) |

---

## How MCP Works

### Request Flow

```
┌─────────────────────────────────────────────────────────┐
│  ErrPilot Analysis/Fix                                  │
│  1. Parse error message                                 │
│  2. Detect context needs                                │
│  3. Call MCP servers for additional context             │
│  4. Inject MCP responses into prompt                    │
│  5. Send enriched prompt to LLM                         │
└─────────────────────────────────────────────────────────┘
         │
         v
┌─────────────────────────────────────────────────────────┐
│  MCP Server (stdio)                                     │
│  1. Initialize connection                               │
│  2. List available tools                                │
│  3. Call specific tool with query                       │
│  4. Return structured response                          │
└─────────────────────────────────────────────────────────┘
```

### Protocol Messages

ErrPilot uses JSON-RPC 2.0 over stdio:

**Initialize:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2024-11-05",
    "clientInfo": { "name": "errpilot", "version": "1.0.0" },
    "capabilities": {}
  }
}
```

**Tools List:**
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/list",
  "params": {}
}
```

**Tool Call:**
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "search_files",
    "arguments": {
      "query": "TypeError undefined",
      "error": "TypeError undefined",
      "cwd": "/path/to/project"
    }
  }
}
```

---

## Examples

### Filesystem Server

```bash
# Add filesystem access server
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem

# Probe to verify
errpilot mcp probe filesystem

# Use during analysis (automatic when enabled)
errpilot analyze "TypeError: Cannot read property 'x' of undefined"
```

---

### Knowledge Server

```bash
# Add knowledge base server
errpilot mcp add knowledge npx -y @modelcontextprotocol/server-knowledge

# Configure with custom knowledge path
errpilot mcp add docs npx -y @mcp/docs-server --path ./docs
```

---

### Custom MCP Server

```bash
# Add custom Python MCP server
errpilot mcp add custom python ./mcp-server.py --host localhost

# Add custom Node.js MCP server
errpilot mcp add custom node ./mcp-server.js --port 3000
```

---

### Multiple Servers

```bash
# Add multiple servers
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem
errpilot mcp add knowledge npx -y @modelcontextprotocol/server-knowledge
errpilot mcp add git npx -y @modelcontextprotocol/server-git

# List all configured servers
errpilot mcp list

# Probe all servers
errpilot mcp probe filesystem
errpilot mcp probe knowledge
errpilot mcp probe git
```

---

## Example Output

### List Output

```
  🔌 MCP Servers
  ─────────────────────────────────────
  filesystem — enabled
    Command: npx -y @modelcontextprotocol/server-filesystem
    Args: -y @modelcontextprotocol/server-filesystem
    Tools: read_file, search_files, list_directory, get_file_info
    Preferred: search_files
  
  knowledge — enabled
    Command: npx -y @modelcontextprotocol/server-knowledge
    Args: -y @modelcontextprotocol/server-knowledge
    Tools: search_knowledge, get_documentation
    Preferred: search_knowledge
  
  git — disabled
    Command: npx -y @modelcontextprotocol/server-git
    Status: Disabled in configuration
```

### Probe Output

```
  🩺 MCP Probe Results
  ─────────────────────────────────────
  
  Server: filesystem
  Status: ✓ OK
  Tool called: search_files
  Response time: 234ms
  Response size: 1,245 chars
  
  Server: knowledge
  Status: ✓ OK
  Tool called: search_knowledge
  Response time: 456ms
  Response size: 2,891 chars
  
  Server: git
  Status: ✗ Failed
  Error: Command failed: npx
```

---

## Context Injection

When MCP is enabled, context is automatically injected:

```
MCP tool context:
- filesystem#search_files
  Found 3 files matching "TypeError undefined":
  - src/utils.js: handleNullCheck function
  - src/api/handler.js: validateInput function
  - tests/utils.test.js: test null handling

- knowledge#search_knowledge
  Documentation excerpts:
  - TypeError handling best practices
  - Null check patterns in JavaScript
```

---

## Configuration Options

### CLI Flags

| Flag | Description |
|------|-------------|
| `--mcp-enabled` | Enable/disable MCP for this run |
| `--mcp-timeout-ms` | Timeout for MCP calls (ms) |
| `--mcp-max-context-chars` | Max chars from MCP context |

### Config Settings

| Setting | Description | Default |
|---------|-------------|---------|
| `mcpEnabled` | Enable MCP integration | `true` |
| `mcpServers` | Array of server configs | `[]` |
| `mcpTimeoutMs` | Default timeout | `3500` |
| `mcpMaxContextChars` | Max context size | `5000` |

---

## Popular MCP Servers

### Official Servers

| Server | Command | Description |
|--------|---------|-------------|
| Filesystem | `npx -y @modelcontextprotocol/server-filesystem` | File operations, search |
| Knowledge | `npx -y @modelcontextprotocol/server-knowledge` | Documentation lookup |
| Git | `npx -y @modelcontextprotocol/server-git` | Git operations |
| Database | `npx -y @modelcontextprotocol/server-database` | Database queries |

### Community Servers

| Server | Command | Description |
|--------|---------|-------------|
| Puppeteer | `npx -y @mcp/puppeteer-server` | Browser automation |
| Fetch | `npx -y @mcp/fetch-server` | Web content fetching |
| Memory | `npx -y @mcp/memory-server` | Persistent memory |

---

## Best Practices

### Server Selection

**Choose tools that:**
- Return relevant context for errors
- Have fast response times (< 3s)
- Handle errors gracefully
- Provide structured output

### Security

**When configuring MCP servers:**
1. **Review server code** — Ensure it's from trusted sources
2. **Limit file access** — Use `cwd` to restrict scope
3. **Avoid secrets** — Don't pass sensitive data via env vars
4. **Enable selectively** — Disable servers not needed

### Performance

**Optimize MCP usage:**
1. **Set timeouts** — Prevent hanging calls
2. **Limit context** — Use `mcpMaxContextChars`
3. **Prioritize tools** — Set preferred `tool` per server
4. **Disable when not needed** — Use `--no-mcp` for simple queries

---

## Troubleshooting

### Server Not Found

**Problem:** MCP server command fails.

**Solutions:**
1. Check command is correct: `errpilot mcp list`
2. Verify npx/node/python is installed
3. Test command manually in terminal

---

### No Tools Available

**Problem:** Server connects but no tools found.

**Solutions:**
1. Check server implements MCP protocol
2. Verify server initialization succeeds
3. Try different server version

---

### Timeout Errors

**Problem:** MCP calls timeout.

**Solutions:**
1. Increase timeout: `--timeout 8000`
2. Check server performance
3. Reduce context size expectations

---

### Context Not Injected

**Problem:** MCP context not appearing in analysis.

**Solutions:**
1. Verify `mcpEnabled: true` in config
2. Check servers are enabled
3. Run `errpilot mcp probe` to test

---

## VS Code Extension

### Configuration

In VS Code settings:

```json
{
  "errpilot.mcpEnabled": true,
  "errpilot.mcpServerConfigs": [
    {
      "name": "filesystem",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem"],
      "enabled": true
    }
  ],
  "errpilot.mcpTimeoutMs": 5000
}
```

### Commands

- **ErrPilot: MCP Add Server** — Add new MCP server
- **ErrPilot: MCP Probe Servers** — Test all configured servers

---

## Related Commands

| Command | Description |
|---------|-------------|
| [`errpilot analyze`](analyze.md) | Analyze errors with MCP context |
| [`errpilot fix`](fix.md) | Generate fixes with MCP context |
| [`errpilot rag`](rag.md) | Local RAG for codebase context |

---

## Resources

- [MCP Specification](https://modelcontextprotocol.io)
- [MCP Servers Registry](https://github.com/modelcontextprotocol/servers)
- [MCP Documentation](https://modelcontextprotocol.io/docs)

---

<div align="center">

**Ready to enhance context?** [Add your first MCP server](#examples) 🚀

</div>
