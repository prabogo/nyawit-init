import { describe, expect, test } from "bun:test";
import { AGENTS, agentById } from "../src/agents";
import { parseJsonc } from "../src/files";
import type { McpSettings } from "../src/types";

const settings: McpSettings = {
  url: "http://localhost:8080/mcp",
  token: "nyawit_mcp_test",
};

function configFor(
  id: string,
  existing: string | null = null,
): unknown {
  const agent = agentById(id);
  if (!agent?.mcp) {
    throw new Error(`no MCP writer for ${id}`);
  }
  return parseJsonc(agent.mcp.merge(existing, settings));
}

describe("agent registry", () => {
  test("registers the five core agents", () => {
    expect(AGENTS.map((agent) => agent.id)).toEqual([
      "opencode",
      "copilot",
      "antigravity",
      "claude-code",
      "cursor",
    ]);
  });

  test("shares AGENTS.md without duplicating agent-specific files", () => {
    const agents = new Set(
      AGENTS.flatMap((agent) => agent.instructions.map((target) => target.path)),
    );
    expect([...agents].sort()).toEqual(["AGENTS.md", "CLAUDE.md"]);
  });
});

describe("MCP config writers", () => {
  test("every agent embeds the same token", () => {
    for (const agent of AGENTS) {
      if (!agent.mcp) {
        continue;
      }
      const config = agent.mcp.merge(null, settings);
      expect(config).toContain(`Bearer ${settings.token}`);
      expect(config).not.toContain("NYAWIT_MCP_TOKEN");
    }
  });

  test("opencode uses mcp.servers and embeds the token", () => {
    expect(configFor("opencode")).toEqual({
      $schema: "https://opencode.ai/config.json",
      mcp: {
        servers: {
          nyawit: {
            type: "remote",
            url: settings.url,
            oauth: false,
            headers: { Authorization: `Bearer ${settings.token}` },
          },
        },
      },
    });
  });

  test("opencode keeps the legacy mcp layout", () => {
    const existing = `{ "mcp": { "existing": { "type": "remote", "url": "x" } } }\n`;
    expect(configFor("opencode", existing)).toEqual({
      mcp: {
        existing: { type: "remote", url: "x" },
        nyawit: {
          type: "remote",
          url: settings.url,
          oauth: false,
          headers: { Authorization: `Bearer ${settings.token}` },
        },
      },
    });
  });

  test("replaces a legacy bridge entry without stale keys", () => {
    const existing = JSON.stringify({
      mcpServers: {
        nyawit: {
          command: "npx",
          args: ["-y", "nyawit-init", "serve"],
        },
      },
    });
    expect(configFor("cursor", existing)).toEqual({
      mcpServers: {
        nyawit: {
          url: settings.url,
          headers: { Authorization: `Bearer ${settings.token}` },
        },
      },
    });
  });

  test("copilot and claude share .mcp.json without losing tools", () => {
    const copilot = agentById("copilot");
    const claude = agentById("claude-code");
    if (!copilot?.mcp || !claude?.mcp) {
      throw new Error("missing writers");
    }
    expect(copilot.mcp.path).toBe(".mcp.json");
    expect(claude.mcp.path).toBe(".mcp.json");
    const first = copilot.mcp.merge(null, settings);
    const second = claude.mcp.merge(first, settings);
    expect(parseJsonc(second)).toEqual({
      mcpServers: {
        nyawit: {
          type: "http",
          url: settings.url,
          headers: { Authorization: `Bearer ${settings.token}` },
          tools: ["*"],
        },
      },
    });
  });

  test("antigravity uses serverUrl", () => {
    expect(configFor("antigravity")).toEqual({
      mcpServers: {
        nyawit: {
          serverUrl: settings.url,
          headers: { Authorization: `Bearer ${settings.token}` },
        },
      },
    });
  });

  test("cursor uses url", () => {
    expect(configFor("cursor")).toEqual({
      mcpServers: {
        nyawit: {
          url: settings.url,
          headers: { Authorization: `Bearer ${settings.token}` },
        },
      },
    });
  });
});