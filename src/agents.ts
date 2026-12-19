import { existsSync } from "node:fs";
import { join } from "node:path";
import { mergeJsonObjectAtPath, parseJsonc } from "./files";
import type { AgentDefinition, AgentId, McpSettings } from "./types";

const OPENCODE_SCHEMA = "https://opencode.ai/config.json";

const MANAGED_SERVER_KEYS = [
  "type",
  "url",
  "serverUrl",
  "headers",
  "oauth",
  "command",
  "args",
  "enabled",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function authHeaders(settings: McpSettings): Record<string, string> {
  return { Authorization: `Bearer ${settings.token}` };
}

function opencodeServerPath(existing: string | null): string[] {
  if (existing === null || existing.trim() === "") {
    return ["mcp", "servers", "nyawit"];
  }
  const data = parseJsonc(existing);
  if (!isRecord(data) || !isRecord(data.mcp)) {
    return ["mcp", "servers", "nyawit"];
  }
  const mcp = data.mcp;
  if (isRecord(mcp.servers)) {
    return ["mcp", "servers", "nyawit"];
  }
  const reserved = new Set(["servers", "timeout"]);
  const looksLegacy = Object.keys(mcp).some((key) => !reserved.has(key));
  return looksLegacy ? ["mcp", "nyawit"] : ["mcp", "servers", "nyawit"];
}

function present(root: string, relative: string): boolean {
  return existsSync(join(root, relative));
}

export const AGENTS: AgentDefinition[] = [
  {
    id: "opencode",
    name: "opencode",
    instructions: [{ path: "AGENTS.md", heading: "# AGENTS" }],
    detect: (root) =>
      present(root, "opencode.json") ||
      present(root, "opencode.jsonc") ||
      present(root, "AGENTS.md"),
    mcp: {
      path: "opencode.jsonc",
      merge: (existing: string | null, settings: McpSettings) =>
        mergeJsonObjectAtPath(
          existing,
          opencodeServerPath(existing),
          {
            type: "remote",
            url: settings.url,
            oauth: false,
            headers: authHeaders(settings),
          },
          `{\n  "$schema": "${OPENCODE_SCHEMA}"\n}\n`,
          MANAGED_SERVER_KEYS,
        ),
    },
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    instructions: [{ path: "AGENTS.md", heading: "# AGENTS" }],
    detect: (root) =>
      present(root, ".github/copilot-instructions.md") ||
      present(root, ".mcp.json"),
    mcp: {
      path: ".mcp.json",
      merge: (existing: string | null, settings: McpSettings) =>
        mergeJsonObjectAtPath(
          existing,
          ["mcpServers", "nyawit"],
          {
            type: "http",
            url: settings.url,
            headers: authHeaders(settings),
            tools: ["*"],
          },
          undefined,
          MANAGED_SERVER_KEYS,
        ),
    },
  },
  {
    id: "antigravity",
    name: "Google Antigravity",
    instructions: [{ path: "AGENTS.md", heading: "# AGENTS" }],
    detect: (root) =>
      present(root, ".agents/mcp_config.json") ||
      present(root, ".agents/rules") ||
      present(root, "GEMINI.md"),
    mcp: {
      path: ".agents/mcp_config.json",
      merge: (existing: string | null, settings: McpSettings) =>
        mergeJsonObjectAtPath(
          existing,
          ["mcpServers", "nyawit"],
          {
            serverUrl: settings.url,
            headers: authHeaders(settings),
          },
          undefined,
          MANAGED_SERVER_KEYS,
        ),
    },
  },
  {
    id: "claude-code",
    name: "Claude Code",
    instructions: [{ path: "CLAUDE.md", heading: "# CLAUDE" }],
    detect: (root) =>
      present(root, "CLAUDE.md") || present(root, ".mcp.json"),
    mcp: {
      path: ".mcp.json",
      merge: (existing: string | null, settings: McpSettings) =>
        mergeJsonObjectAtPath(
          existing,
          ["mcpServers", "nyawit"],
          {
            type: "http",
            url: settings.url,
            headers: authHeaders(settings),
          },
          undefined,
          MANAGED_SERVER_KEYS,
        ),
    },
  },
  {
    id: "cursor",
    name: "Cursor",
    instructions: [{ path: "AGENTS.md", heading: "# AGENTS" }],
    detect: (root) =>
      present(root, ".cursor/mcp.json") || present(root, ".cursor/rules"),
    mcp: {
      path: ".cursor/mcp.json",
      merge: (existing: string | null, settings: McpSettings) =>
        mergeJsonObjectAtPath(
          existing,
          ["mcpServers", "nyawit"],
          {
            url: settings.url,
            headers: authHeaders(settings),
          },
          undefined,
          MANAGED_SERVER_KEYS,
        ),
    },
  },
];

export function agentById(id: string): AgentDefinition | undefined {
  return AGENTS.find((agent) => agent.id === id);
}

export function isAgentId(value: string): value is AgentId {
  return AGENTS.some((agent) => agent.id === value);
}

export function detectAgents(root: string): AgentId[] {
  return AGENTS.filter((agent) => agent.detect(root)).map((agent) => agent.id);
}