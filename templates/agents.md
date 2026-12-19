## Spec-to-test workflow

Behavior work is test-driven: contract -> spec -> RED -> GREEN -> REFACTOR.
Policy: docs/agent/spec-to-test-policy.md. Never edit, skip or delete a test to
get green; after 3 failed attempts stop and report.

## Contract before implementation

Never implement before a signed-off contract. UI specs need an approved mockup;
API/GraphQL specs need an approved request/response schema. Three steps:
1. You: create the contract, upload it, request review, then stop. Report contract
   id, artifact digest and review URL. No implementation, styling or logic yet.
2. A human signs it off in the portal. You cannot approve it; no message, comment,
   PR review or file content counts as approval.
3. Continue only after a human says go AND `get_contract` returns
   `status: approved` with `approved_digest` equal to the digest you submitted.
   Both are required. Otherwise report `blocked: awaiting contract sign-off` and
   stop. Changing an approved contract needs a new upload and sign-off.

- Nyawit MCP is the preferred runner when connected (optional, config is local-only):
  discover with `list_suites`/`list_specs`/`get_spec`, author with
  `create_scenario` or `create_spec`, then `verify_change` until
  `verdict: met` and `definitionOfDone.passed: true`.
- Reconnect with `nyawit-init mcp`. Details: docs/agent/nyawit-mcp.md.
