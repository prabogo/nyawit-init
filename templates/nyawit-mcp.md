# Nyawit MCP

Nyawit is a Playwright testing portal: UI/E2E journeys, REST API, GraphQL and
custom Playwright specs. When connected it is the preferred runner for
test-first work. Contract approval and sign-off are human-only.

## Connection

Self-hosted Nyawit is a shared capability, not per-repo infrastructure: many
repositories and agents connect to the same deployment, each with its own token.
Use the configured endpoint; do not start a separate portal per repository.

- Endpoint: `POST {backend}/mcp` (default `http://localhost:8080/mcp`)
- Auth: `Authorization: Bearer nyawit_mcp_...`
- Token: create in the portal under **MCP** (`/dashboard/mcp`), shown once.
- Config is local and gitignored; on a fresh clone rerun `nyawit-init mcp`.
  Without MCP, use the repository's own test runner.

## Workflow

1. **Discover**: `list_suites`, `list_specs`, `get_spec`; use `list_flows` /
   `get_flow` for journeys. Reuse real ids before writing.
2. **Contract**: before implementing, author the spec's `ui-mockup`,
   `api-schema` or `graphql-schema`, call `create_contract`, then
   `request_contract_review`, and stop. Report contract id, artifact digest and
   review URL. Continue only after a human says go AND `get_contract` returns
   `status: approved` with `approved_digest` equal to the digest you submitted.
   Otherwise report `blocked: awaiting contract sign-off` and stop. Approval is
   human-only and there is no `approve_contract` MCP tool. A changed contract
   needs a new upload and sign-off. Contract reads return `latestSignoff` and
   `previousRejection`: if rejected, act on `latestSignoff.comment`; the next
   upload links the rejected contract and returns its note as `previousRejection`.
   UI mockups are shared by bundle digest: uploading the same zip for several specs
   reuses one contract, and one approval covers them all.
3. **Author**: `create_scenario` for UI journeys or `create_spec` for
   API/GraphQL/custom Playwright (`qa.request`, fixture `env("KEY")`);
   `update_spec` to refine. Use `create_suite` / `update_suite` if setup is
   missing and `create_flow` / `update_flow` to order specs.
4. **Verify**: `verify_change` with a commit/diff, or explicit `specs` /
   `flows` before a commit exists. It resolves touched specs and flows, drives
   the red-green-refactor cycle, runs touched flows, and returns verdicts,
   evidence digests, any failing HTTP call, `definitionOfDone` and the next
   action. Repeat following `next` until `verdict: met` and
   `definitionOfDone.passed: true`. Do not stop at green. A red run that passes
   is `unmet`: fix the test. `unavailable` is never a pass.
5. **Inspect**: `get_run` / `get_run_evidence` only when diagnosing HTTP calls,
   console output, screenshots or traces.

## Environment

Keep `BASE_URL`, tokens, tenant/account ids and fixtures in suite/spec/flow
`env` (or `envByEnvironment`), not in source. Precedence: run override -> flow
env -> spec env -> suite env; `environment` defaults to `dev`. In Playwright
source read `env("KEY")` from the fixture; `create_scenario` uses `$KEY` (must
exist in env, or set spec env afterwards with `update_spec`). Never hardcode
secrets.

## Tools

| Area | Tools |
|---|---|
| Suites | `list_suites` `create_suite` `update_suite` |
| Specs | `list_specs` `get_spec` `create_spec` `create_scenario` `update_spec` |
| Flows | `list_flows` `get_flow` `create_flow` `update_flow` |
| Contracts | `create_contract` `request_contract_review` `get_contract` `list_contracts` `get_contract_diff` |
| Runs | `run_spec` `run_flow` `get_run` |
| Verify | `verify_change` |
| Evidence | `get_run_evidence` |

Use `run_spec` / `run_flow` only for ad-hoc runs; `run_spec` accepts
`failedOnly` to retry failed tests. Destructive/admin operations (deletes,
cancels, cycle administration, runner status), sign-off writes and contract
approval/rejection actions are not exposed over MCP; use the dashboard or REST
API. Contract reads still return `latestSignoff` and `previousRejection` so an
agent can act on a rejection note.
