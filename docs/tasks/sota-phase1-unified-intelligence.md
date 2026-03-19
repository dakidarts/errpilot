# SOTA Phase 1 Task

Status: in-progress
Owner: ErrPilot core
Scope: Node CLI + VS Code extension

## Objectives

Implement and ship end-to-end:

1. Unified MCP Tool Calling
2. Multi-Agent Error Triage
3. Codebase-Aware RAG Index
4. Self-Healing Fix Loops
5. Confidence-Calibrated Outputs
6. Skills Discovery and Configuration

## CLI Deliverables

- MCP
  - Configurable MCP server registry
  - Stdio MCP invocation for context/tools during analysis/fix
  - Commands: `errpilot mcp list|add|remove|probe`
- Multi-agent triage
  - Parallel lanes: root cause, fix plan, risk review
  - Merge/consensus response
  - Command/flag support in `analyze` and `fix`
- RAG
  - Local lexical index for source/docs/runbooks
  - Citation injection into prompt context
  - Commands: `errpilot rag build|query|stats`
- Self-heal
  - Iterative loop: propose patch -> apply -> validate -> rollback/retry (bounded)
  - Command: `errpilot heal`
- Confidence calibration
  - Historical fix-success tracking and confidence adjustment
  - Explainability metadata
- Skills
  - Detect skills from Codex/Claude/VS Code conventions
  - Optional custom skill paths
  - Command: `errpilot skills list`

## VS Code Extension Deliverables

- Workspace MCP server settings + connect/probe actions
- Multi-agent lane output panel with consensus block
- Diagnostics/contextual citations card from RAG hits
- One-click Apply + Validate with rollback via self-heal command
- Confidence badge + rationale panel
- Skills detection panel and custom path settings

## Acceptance Criteria

- `npm run check:prompts` passes
- `npm run check:docs` passes
- Node tests pass
- Python tests pass
- VS Code extension build passes
- New docs added for every new top-level CLI command
