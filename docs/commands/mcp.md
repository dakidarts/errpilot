# mcp

Manage MCP server integration for context/tool calling.

## Usage

```bash
errpilot mcp list
errpilot mcp add filesystem npx -y @modelcontextprotocol/server-filesystem
errpilot mcp probe filesystem
errpilot mcp remove filesystem
```

## Subcommands

- `list`: show configured MCP servers.
- `add`: add/update one server entry.
- `probe`: run a health/tool call probe.
- `remove`: delete server entry.
