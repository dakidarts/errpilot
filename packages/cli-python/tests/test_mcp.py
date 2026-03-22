from __future__ import annotations

from errpilot.mcp import detect_mcp_sources, infer_mcp_environment, get_mcp_servers, build_mcp_context


def test_detect_mcp_sources_includes_builtin() -> None:
    sources = detect_mcp_sources()
    builtin = next((item for item in sources if item.get("id") == "errpilot-builtin-mcp"), None)
    assert builtin is not None
    assert builtin.get("exists") is True
    assert int(builtin.get("serverCount") or 0) > 0


def test_infer_mcp_environment_explicit() -> None:
    env = infer_mcp_environment(requested_environment="prod", query="TypeError")
    assert env.get("resolved") == "prod"
    assert env.get("reason") == "explicit"


def test_get_mcp_servers_ranks_mode_environment_matches() -> None:
    servers = get_mcp_servers(
        query="SEV1 production incident rollback 5xx",
        mode="fix",
        max_calls=2,
        servers=[
            {
                "id": "dev-server",
                "name": "Dev Server",
                "command": "node",
                "args": ["-e", "process.exit(0)"],
                "enabled": True,
                "environment": "dev",
                "modes": ["analyze"],
                "tags": ["workspace"],
            },
            {
                "id": "prod-server",
                "name": "Prod Server",
                "command": "node",
                "args": ["-e", "process.exit(0)"],
                "enabled": True,
                "environment": "prod",
                "modes": ["fix"],
                "tags": ["incident", "runbook"],
            },
        ],
    )
    assert len(servers) == 2
    assert str(servers[0].get("id")) == "prod-server"


def test_build_mcp_context_reports_no_active_servers_with_prod_inference() -> None:
    ctx = build_mcp_context(
        "SEV1 production incident with rollback and 5xx",
        enabled=True,
        mode="fix",
        environment="auto",
        servers=[
            {
                "id": "disabled-template",
                "name": "Disabled Template",
                "command": "",
                "enabled": True,
            }
        ],
    )

    assert ctx.get("enabled") is True
    assert ctx.get("mode") == "fix"
    assert ctx.get("environment") == "prod"
    assert ctx.get("reason") == "no-active-servers"
    assert (ctx.get("selected_servers") or []) == []
