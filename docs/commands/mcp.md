# `errpilot mcp` — MCP Runtime and Adapters

Build and use adapter-based MCP context for `analyze` and `fix`, plus manage MCP server configs.

## Synopsis

```bash
# Node CLI
errpilot mcp list
errpilot mcp sources
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem --tool search_files --env dev --mode analyze fix
errpilot mcp probe filesystem --query "TypeError undefined"

# Python CLI
/opt/homebrew/bin/python3.11 -m errpilot.cli mcp list
/opt/homebrew/bin/python3.11 -m errpilot.cli mcp sources
```

## Runtime Model

MCP now follows the same runtime pattern as Skills, RAG, and Memory:

- `errpilot-builtin-mcp` adapter with built-in MCP server templates
- workspace/global adapters (`.errpilot`, `.codex`, `.claude`, `.vscode`)
- config adapters (`mcpServerConfigs` / `mcp_server_configs`, legacy `mcpServers` / `mcp_servers`)
- optional custom adapters from config (`mcpCustomPaths` / `mcp_custom_paths`)
- environment-aware ranking (`auto|dev|prod`) and mode-aware scoring (`analyze|fix`)
- prompt context injection with source-attributed MCP call results

## Subcommands

### `errpilot mcp list`

List active runtime MCP servers (ranked by mode/environment/query).

```bash
errpilot mcp list
errpilot mcp list --mode fix --env prod --query "SEV1 rollback"
errpilot mcp list --json
```

Options:

- `--mode <analyze|fix>` runtime mode filter
- `--env <auto|dev|prod>` environment mode
- `--query <text>` ranking hint text
- `--custom-paths <path...>` additional adapter paths
- `--json` JSON output

### `errpilot mcp sources`

List detected MCP adapters and server coverage.

```bash
errpilot mcp sources
errpilot mcp sources --json
```

### `errpilot mcp add`

Add or update an MCP server config entry.

```bash
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem --tool search_files
errpilot mcp add docs npx -y @modelcontextprotocol/server-fetch --env prod --mode analyze fix --tag docs api
```

Options:

- `--tool <name>` preferred MCP tool name
- `--env <auto|dev|prod>` server environment affinity
- `--mode <analyze|fix...>` allowed runtime modes
- `--tag <tag...>` ranking tags
- `--cwd <path>` working directory override
- `--priority <n>` ranking priority boost
- `--disabled` add server in disabled state

### `errpilot mcp remove <name>`

Remove an MCP server config entry.

### `errpilot mcp probe <name>`

Probe one MCP server using initialize/list/call flow.

```bash
errpilot mcp probe filesystem
errpilot mcp probe filesystem --query "Traceback" --timeout 5000
errpilot mcp probe filesystem --json
```

## Analyze/Fix Integration

MCP context can be injected during `analyze`, `fix`, `run`, `heal`, and `incident`.

### Node CLI flags

- `--mcp/--no-mcp`
- `--mcp-timeout-ms <ms>`
- `--mcp-max-context-chars <n>`
- `--mcp-max-calls <n>`
- `--mcp-env <auto|dev|prod>`
- `--mcp-custom-paths <path...>`

### Python CLI flags

- `--mcp/--no-mcp`
- `--mcp-timeout-ms <ms>`
- `--mcp-max-context-chars <n>`
- `--mcp-max-calls <n>`
- `--mcp-env <auto|dev|prod>`
- `--mcp-custom-paths <path...>`

## Configuration

### Node config keys

- `mcpEnabled` (default `false`)
- `mcpServerConfigs` (default `[]`)
- `mcpServers` (legacy, still supported)
- `mcpTimeoutMs` (default `3500`)
- `mcpMaxContextChars` (default `5000`)
- `mcpEnvironment` (default `auto`)
- `mcpMaxCalls` (default `3`)
- `mcpCustomPaths` (default `[]`)

### Python config keys

- `mcp_enabled` (default `False`)
- `mcp_server_configs` (default `[]`)
- `mcp_servers` (legacy, still supported)
- `mcp_timeout_ms` (default `3500`)
- `mcp_max_context_chars` (default `5000`)
- `mcp_environment` (default `auto`)
- `mcp_max_calls` (default `3`)
- `mcp_custom_paths` (default `[]`)

## VS Code Settings

- `errpilot.mcpEnabled`
- `errpilot.mcpServerConfigs`
- `errpilot.mcpTimeoutMs`
- `errpilot.mcpMaxContextChars`
- `errpilot.mcpEnvironment`
- `errpilot.mcpMaxCalls`
- `errpilot.mcpCustomPaths`
