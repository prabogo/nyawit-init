# nyawit-init

Inject a lean **contract → spec → RED → GREEN → REFACTOR** workflow into a
repository's AI coding agent, and optionally connect the [Nyawit](../nyawit) MCP
for one-call change verification.

The test-driven policy works on its own. Nyawit MCP is the better experience:
it runs Playwright at its core, so it covers UI/E2E, REST API, GraphQL and
custom Playwright specs, and `verify_change` drives red through green while
returning verdicts, evidence digests, any failing HTTP call and the next action.
The injected context is intentionally compact so the agent is not buried in
duplicate workflow prose.

## Quick start

```bash
# from the repository you want to initialize
bunx nyawit-init
# or
npx nyawit-init
```

The flow:

1. **Choose agents** — opencode, GitHub Copilot, Google Antigravity, Claude
   Code, Cursor.
2. **Add the TDD + contract context** — writes the spec-to-test policy, the
   contract guide and a managed instruction block so the agent understands the
   workflow automatically.
3. **Connect Nyawit MCP (optional)** — paste the backend URL and token; the token
   is written into each agent's local MCP config and those config files are
   added to `.gitignore`.

## What it writes

| Path | Purpose |
|---|---|
| `docs/agent/spec-to-test-policy.md` | Concise spec-to-test policy |
| `docs/agent/contracts.md` | Contract lifecycle, artifacts and review rules |
| `docs/agent/nyawit-mcp.md` | Lean Nyawit MCP workflow and tool list |
| `AGENTS.md` / `CLAUDE.md` | Short managed workflow block between markers |
| `opencode.jsonc` | opencode MCP config (when connected) |
| `.mcp.json` | Copilot + Claude Code MCP config (when connected) |
| `.agents/mcp_config.json` | Antigravity MCP config (when connected) |
| `.cursor/mcp.json` | Cursor MCP config (when connected) |
| `.gitignore` | Ensures the MCP config files are ignored |

With MCP connected, the agent config files contain the token and are added to
`.gitignore`, so they stay local to this clone. A fresh clone has no MCP config
until you reconnect; the injected workflow treats MCP as optional, so that does
not change how tests are written or run.

The instruction block is delimited by:

```md
<!-- nyawit:spec-to-test:v2:start -->
...
<!-- nyawit:spec-to-test:end -->
```

Re-running updates that block in place and upgrades an older v1 block to the
contract-aware v2 block. Content outside the markers is never touched, and MCP
JSON is merged with existing servers.

## Options

```text
init    Inject the spec-to-test context and optionally connect Nyawit MCP (default)
mcp     Add or refresh the Nyawit MCP configuration
doctor  Check context files, MCP connectivity, contract tools and pending contracts

--agents <list>      opencode, copilot, antigravity, claude-code, cursor
--mcp-url <url>      Backend URL or /mcp endpoint (default http://localhost:8080/mcp)
--mcp-token <token>  Token stored in the local agent config; prompted when omitted
--no-mcp             Skip the MCP step
--yes, -y            Non-interactive defaults
--dry-run            Show the plan without writing files
--help, -h           Show help
--version, -v        Print the version
```

Examples:

```bash
# TDD context only
bunx nyawit-init --agents opencode,claude-code --no-mcp --yes

# Connect the MCP config (the token is stored in the gitignored agent config)
bunx nyawit-init mcp --agents opencode --mcp-url http://localhost:8080/mcp \
  --mcp-token nyawit_mcp_...

# Preview without writing
bunx nyawit-init --agents opencode --dry-run
```

## Tokens

`nyawit-init` reads the token from `--mcp-token` or a hidden prompt and writes it
into each selected agent's local MCP config. It never reads `.env` or the ambient
environment, and never writes the token to a tracked file.

| Agent | Config file |
|---|---|
| opencode | `opencode.jsonc` |
| Copilot, Claude Code | `.mcp.json` |
| Antigravity | `.agents/mcp_config.json` |
| Cursor | `.cursor/mcp.json` |

Those config files are added to `.gitignore` because they hold the secret. A
fresh clone therefore has no MCP config; re-run `nyawit-init mcp` with the token
to reconnect. The injected workflow treats MCP as optional, so a missing config
changes nothing about how tests are written or run. If a config file was already
tracked before you added it to `.gitignore`, untrack it once with
`git rm --cached <file>` so the token is not committed.

Create or revoke tokens in the portal under **MCP** (`/dashboard/mcp`). Tokens
are shown once; the portal stores only a hash. Error messages are redacted.

## How the cycle maps to Nyawit

| Policy step | Nyawit |
|---|---|
| Contract | author the `ui-mockup`, `api-schema` or `graphql-schema`, call `create_contract` then `request_contract_review`, and stop; continue only after a human signs off and `get_contract` returns `status: approved` with the digest you submitted. If rejected, act on `latestSignoff.comment`; the next upload returns that note as `previousRejection`. UI mockups are shared by bundle digest, so uploading the same zip across specs reuses one contract and one approval covers all linked specs |
| RED | create the spec (`create_scenario` for UI, `create_spec` for API/GraphQL/custom), then call `verify_change` with `specs: [specId]` or a commit/diff; red must fail |
| GREEN | implement, then call `verify_change` again until `verdict: met`; green must pass |
| REFACTOR | refactor, then repeat `verify_change`; only `definitionOfDone.passed: true` completes the cycle |
| Evidence | `get_run` / `get_run_evidence` read captured HTTP calls and screenshots only when diagnosing |

The MCP surface is lean by design: discover, contract, author, verify with
`verify_change`, and inspect with `get_run` / `get_run_evidence`; destructive,
admin and human-only actions (including contract approval/rejection and sign-off
writes) live in the dashboard and REST API. Contract reads still return the
latest decision and previous rejection note.

## Development

```bash
bun install
bun run typecheck
bun test
bun run build      # bundles dist/cli.js (templates stay in templates/)
```

Publish with `npm publish` after the prepublish checks pass. The package is not
published by this workspace.
