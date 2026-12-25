import { describe, expect, test } from "bun:test";
import { checkMcp, checkMcpContracts, normalizeMcpUrl } from "../src/mcp-client";

const token = "nyawit_mcp_secret";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stub(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {})) as typeof fetch;
}

describe("normalizeMcpUrl", () => {
  test("appends the mcp path", () => {
    expect(normalizeMcpUrl("http://localhost:8080")).toBe(
      "http://localhost:8080/mcp",
    );
    expect(normalizeMcpUrl("http://localhost:8080/mcp/")).toBe(
      "http://localhost:8080/mcp",
    );
  });
});

describe("checkMcp", () => {
  test("initializes and lists suites", async () => {
    let calls = 0;
    const fetchImpl = stub((url, init) => {
      expect(url).toBe("http://localhost:8080/mcp");
      const headers = init.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Bearer ${token}`);
      calls += 1;
      const body = JSON.parse(String(init.body)) as { method: string };
      if (body.method === "initialize") {
        return jsonResponse({ jsonrpc: "2.0", id: 1, result: {} });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id: 2,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify([{ id: "s1" }, { id: "s2" }]),
            },
          ],
        },
      });
    });

    const result = await checkMcp(
      { url: "http://localhost:8080", token },
      fetchImpl,
    );
    expect(result.ok).toBe(true);
    expect(result.suites).toBe(2);
    expect(calls).toBe(2);
  });

  test("reports authentication failures without leaking the token", async () => {
    const fetchImpl = stub(() => jsonResponse({ error: "unauthorized" }, 401));
    const result = await checkMcp(
      { url: "http://localhost:8080/mcp", token },
      fetchImpl,
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("authentication");
    expect(result.message).not.toContain(token);
  });

  test("parses event-stream responses", async () => {
    const fetchImpl = stub(
      () =>
        new Response(
          `event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\n`,
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    );
    const result = await checkMcp(
      { url: "http://localhost:8080/mcp", token },
      fetchImpl,
    );
    expect(result.ok).toBe(true);
  });

  test("handles unreachable servers", async () => {
    const fetchImpl = stub(() => {
      throw new Error("connect ECONNREFUSED");
    });
    const result = await checkMcp(
      { url: "http://127.0.0.1:1", token },
      fetchImpl,
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ECONNREFUSED");
  });
});
describe("checkMcpContracts", () => {
  test("reports contract tools and specs without approved contracts", async () => {
    const fetchImpl = stub((_url, init) => {
      const body = JSON.parse(String(init.body)) as { id: number; method: string };
      if (body.method === "initialize") {
        return jsonResponse({ jsonrpc: "2.0", id: 1, result: {} });
      }
      if (body.method === "tools/list") {
        return jsonResponse({
          jsonrpc: "2.0",
          id: 2,
          result: {
            tools: [
              { name: "create_contract" },
              { name: "request_contract_review" },
              { name: "get_contract" },
              { name: "list_contracts" },
              { name: "get_contract_diff" },
            ],
          },
        });
      }
      if (body.id === 3) {
        return jsonResponse({
          jsonrpc: "2.0",
          id: 3,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify([
                  { id: "spec_1", name: "Checkout", metadata: { builder: "api", operation: "op:POST /checkout" } },
                ]),
              },
            ],
          },
        });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id: 4,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify([
                { id: "c1", subject: "op:GET /other", status: "approved" },
                {
                  id: "c2",
                  subject: "op:POST /checkout",
                  status: "rejected",
                  latestSignoff: {
                    decision: "rejected",
                    comment: "Add the error state.",
                  },
                },
              ]),
            },
          ],
        },
      });
    });
    const result = await checkMcpContracts(
      { url: "http://localhost:8080/mcp", token },
      fetchImpl,
    );
    expect(result.ok).toBe(true);
    expect(result.tools).toContain("get_contract_diff");
    expect(result.missingContracts[0]).toContain("op:POST /checkout");
    expect(result.rejectedContracts[0]).toMatchObject({
      subject: "op:POST /checkout",
      comment: "Add the error state.",
    });
  });

  test("matches a shared UI mockup contract through spec usages", async () => {
    const fetchImpl = stub((_url, init) => {
      const body = JSON.parse(String(init.body)) as { id: number; method: string };
      if (body.method === "initialize") {
        return jsonResponse({ jsonrpc: "2.0", id: 1, result: {} });
      }
      if (body.method === "tools/list") {
        return jsonResponse({
          jsonrpc: "2.0",
          id: 2,
          result: {
            tools: [
              { name: "create_contract" },
              { name: "request_contract_review" },
              { name: "get_contract" },
              { name: "list_contracts" },
              { name: "get_contract_diff" },
            ],
          },
        });
      }
      if (body.id === 3) {
        return jsonResponse({
          jsonrpc: "2.0",
          id: 3,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify([
                  {
                    id: "spec_login",
                    name: "Login",
                    metadata: { builder: "ui-scenario", route: "index.html" },
                  },
                  {
                    id: "spec_dashboard",
                    name: "Dashboard",
                    metadata: { builder: "ui-scenario", route: "dashboard.html" },
                  },
                  {
                    id: "spec_rejected",
                    name: "Settings",
                    metadata: { builder: "ui-scenario", route: "settings.html" },
                  },
                ]),
              },
            ],
          },
        });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id: 4,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify([
                {
                  id: "c1",
                  kind: "ui-mockup",
                  subject: "mockup:aaa",
                  status: "approved",
                  usages: [
                    { specId: "spec_login", route: "index.html" },
                    { specId: "spec_dashboard", route: "dashboard.html" },
                  ],
                },
                {
                  id: "c2",
                  kind: "ui-mockup",
                  subject: "mockup:bbb",
                  status: "rejected",
                  usages: [{ specId: "spec_rejected", route: "settings.html" }],
                  latestSignoff: {
                    decision: "rejected",
                    comment: "Add the settings error state.",
                  },
                },
              ]),
            },
          ],
        },
      });
    });
    const result = await checkMcpContracts(
      { url: "http://localhost:8080/mcp", token },
      fetchImpl,
    );
    expect(result.ok).toBe(true);
    expect(result.missingContracts).toHaveLength(1);
    expect(result.missingContracts[0]).toContain("Settings");
    expect(result.rejectedContracts[0]).toMatchObject({
      comment: "Add the settings error state.",
    });
  });
});
