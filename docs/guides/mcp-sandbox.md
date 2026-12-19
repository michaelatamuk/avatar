# Sandbox policy for untrusted MCP servers and code tools

Untrusted MCP servers and code tools should run behind a sandbox backend with
per-session limits. This policy layer keeps the configuration and approval gate;
adapters require an operator-run container gateway or microVM service.

## Backends

- `container-gateway` - configure `AVATAR_SANDBOX_CONTAINER_GATEWAY_URL` to route
  untrusted MCP servers through a container gateway.
- `microvm` - configure `AVATAR_SANDBOX_MICROVM_URL` for per-session microVMs.
- `windows-stdio-allowlist` (default) - plain Windows stdio servers are allowed
  only for explicitly allowlisted executable names (`python`, `node`, `uv`, ...)
  with no shell metacharacters.

## Limits

`limits`: `wall_timeout_seconds` (1-600), `max_output_bytes` (256-10 MB),
`max_requests` (1-500), `memory_mb` (64-16384), `cpu_percent` (5-100).
`SandboxSessionTracker` enforces request, output and wall-time budgets per session.

## Endpoints

- `GET /api/mcp/sandbox/status` - backend availability, limits, allowlist.
- `GET /api/mcp/sandbox/settings` / `PUT /api/mcp/sandbox/settings` - configure
  backend, limits, allowlist and untrusted-approval requirement.
- `POST /api/mcp/sandbox/check` - evaluate a server/command; untrusted calls
  require approval unless a valid short-lived approval token is presented.
- `POST /api/mcp/sandbox/approve` - issue a 5-minute HMAC approval token bound to
  the server id and executable after a human approval.
