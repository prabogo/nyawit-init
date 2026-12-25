# Spec-to-Test Policy

Behavior is specified first, expressed as a failing test (RED), made to pass
with minimal code (GREEN), then cleaned up without changing behavior
(REFACTOR).

## 0. Contract gate

Before RED, a human must freeze the expectation for the spec's blueprint type:

- `ui-scenario`: an approved `ui-mockup` bundle with the route and selector contract.
- `api` / `graphql`: an approved request/response schema for each touched operation.

Author it with `create_contract`, then `request_contract_review`, then stop. Never
implement before sign-off. After a human says go, call `get_contract` and verify both:
`status: "approved"` and `approved_digest` equals the digest you submitted. If either
is missing, report `blocked: awaiting contract sign-off` and stop. If rejected, fix the
artifact using `latestSignoff.comment`; the next upload returns that note as
`previousRejection`. UI mockups are shared by bundle digest: one approved bundle can
cover several specs, and each spec checks its route and selectors against it. A
derived schema never satisfies the gate.

## 1. Spec

Use the first source that applies: workflow artifacts, existing ticket/issue/
README/request, or a short inline spec. Inline spec format:

    S1: Given <context>, when <action>, then <observable outcome>.
    Error cases: ...
    Assumptions: ...
    Out of scope: ...

Ask only when ambiguity would change behavior. Reference the behavior in tests
(`spec: <ref>` or a descriptive test name).

## 2. RED

1. Write the test through the public interface for the next scenario.
2. Add only minimal stubs if needed; no behavior.
3. Run the targeted test and confirm it fails for the right reason (assertion
   or missing behavior), not compile/import/fixture/timeout errors.
4. If it passes immediately, stop: the behavior exists or the test asserts
   nothing useful.
5. Tests are frozen after RED: never edit, skip or delete one to get green.

## 3. GREEN

1. Write the simplest production code that passes the red tests without
   breaking passing ones. Add nothing the spec does not require.
2. Never weaken assertions, hardcode expected values, mock the unit under
   test, or branch on a test environment.
3. Missing behavior in the spec: update the spec, then return to RED.
4. If a frozen test seems wrong: stop and report which test and why; wait for a
   human decision, then redo RED.
5. Same failure after 3 attempts: stop and report what you tried.

## 4. REFACTOR

Only with targeted tests green. Take small steps, rerun targeted tests, keep
behavior and assertions unchanged, remove duplication and dead code. Finish
with the full suite and lint.

## 5. Bugs, existing code, size

- Behavior change: update the contract if it changes -> spec -> RED -> GREEN -> REFACTOR.
- Bug fix: write the failing regression test first.
- Untested code: add characterization tests before changing behavior.
- Tiny change: one-line spec and one test are enough.
- Pure refactor/docs/config with no behavior: existing tests are the safety
  net; state if the cycle does not apply.

## 6. Done gate

- Every scenario is covered by a passing test.
- Each test was seen failing for the right reason before its code existed.
- No test was edited, skipped or deleted after RED.
- Full suite and lint pass.
- Code matches the spec with no extra behavior.

## 7. Stop and report when

- the spec is ambiguous, contradictory or silent on needed behavior;
- a frozen test appears wrong;
- the same failure survives 3 attempts;
- a test is flaky;
- the work needs changes outside the current unit.

Report briefly: `Spec`, `RED`, `GREEN`, `REFACTOR`, `Notes`.

## 8. Nyawit MCP (optional)

When Nyawit MCP is connected it is the preferred runner for behavior Playwright
can exercise: author the spec (`create_scenario` for UI, `create_spec` for
API/GraphQL/custom), then call `verify_change` with a commit/diff or explicit
`specs`. Repeat until `verdict: met` and `definitionOfDone.passed: true`
(refactor is required by default; green alone is not done). Read
`get_run` / `get_run_evidence` only when diagnosing. Without MCP, use the
repository's own test runner. See `docs/agent/nyawit-mcp.md`.
