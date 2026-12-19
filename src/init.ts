import { join } from "node:path";
import { agentById } from "./agents";
import {
  ensureGitignore,
  parseJsonc,
  readText,
  upsertMarkedBlock,
  writeText,
} from "./files";
import { loadTemplate } from "./templates";
import type { AgentId, McpSettings } from "./types";

export interface InitOptions {
  cwd: string;
  agents: AgentId[];
  mcp?: McpSettings;
  dryRun?: boolean;
}

export type FileActionKind = "created" | "updated" | "unchanged";

export interface FileAction {
  path: string;
  kind: FileActionKind;
}

export interface InitReport {
  root: string;
  files: FileAction[];
  mcpConfigured: boolean;
  tokenSaved: boolean;
}

const POLICY_PATH = "docs/agent/spec-to-test-policy.md";
const MCP_DOC_PATH = "docs/agent/nyawit-mcp.md";
const CONTRACTS_DOC_PATH = "docs/agent/contracts.md";
const GITIGNORE_PATH = ".gitignore";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function serverPresent(data: unknown, agentId: AgentId): boolean {
  if (!isRecord(data)) {
    return false;
  }
  if (agentId === "opencode") {
    const mcp = data.mcp;
    if (!isRecord(mcp)) {
      return false;
    }
    if (isRecord(mcp.nyawit)) {
      return true;
    }
    return isRecord(mcp.servers) && isRecord(mcp.servers.nyawit);
  }
  const servers = data.mcpServers;
  return isRecord(servers) && isRecord(servers.nyawit);
}

function mcpAlreadyConfigured(root: string, agents: AgentId[]): boolean {
  for (const id of agents) {
    const agent = agentById(id);
    if (!agent?.mcp) {
      continue;
    }
    const text = readText(join(root, agent.mcp.path));
    if (text === null) {
      continue;
    }
    try {
      if (serverPresent(parseJsonc(text), id)) {
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
}

export function renderAgentBlock(template: string): string {
  return template.trimEnd();
}

export async function runInit(options: InitOptions): Promise<InitReport> {
  const root = options.cwd;
  const mcpConfigured =
    options.mcp !== undefined || mcpAlreadyConfigured(root, options.agents);
  const [agentsTemplate, policyTemplate, mcpTemplate, contractsTemplate] =
    await Promise.all([
      loadTemplate("agents.md"),
      loadTemplate("spec-to-test-policy.md"),
      loadTemplate("nyawit-mcp.md"),
      loadTemplate("contracts.md"),
    ]);

  const planned = new Map<string, string>();
  const block = renderAgentBlock(agentsTemplate);
  for (const id of options.agents) {
    const agent = agentById(id);
    if (!agent) {
      continue;
    }
    for (const target of agent.instructions) {
      const existing = planned.has(target.path)
        ? (planned.get(target.path) ?? null)
        : readText(join(root, target.path));
      planned.set(
        target.path,
        upsertMarkedBlock(existing, block, target.heading),
      );
    }
  }

  planned.set(POLICY_PATH, policyTemplate);
  planned.set(MCP_DOC_PATH, mcpTemplate);
  planned.set(CONTRACTS_DOC_PATH, contractsTemplate);

  if (options.mcp !== undefined) {
    for (const id of options.agents) {
      const agent = agentById(id);
      if (!agent?.mcp) {
        continue;
      }
      const current = planned.has(agent.mcp.path)
        ? (planned.get(agent.mcp.path) ?? null)
        : readText(join(root, agent.mcp.path));
      planned.set(agent.mcp.path, agent.mcp.merge(current, options.mcp));
    }
  }

  let tokenSaved = false;
  if (options.mcp !== undefined) {
    const patterns: string[] = [];
    const seen = new Set<string>();
    for (const id of options.agents) {
      const agent = agentById(id);
      if (agent?.mcp && !seen.has(agent.mcp.path)) {
        seen.add(agent.mcp.path);
        patterns.push(agent.mcp.path);
      }
    }
    if (patterns.length > 0) {
      planned.set(
        GITIGNORE_PATH,
        ensureGitignore(readText(join(root, GITIGNORE_PATH)), patterns),
      );
    }
    tokenSaved = true;
  }

  const files: FileAction[] = [];
  for (const [path, after] of planned) {
    const before = readText(join(root, path));
    const kind: FileActionKind =
      before === null ? "created" : before === after ? "unchanged" : "updated";
    if (kind !== "unchanged" && options.dryRun !== true) {
      writeText(join(root, path), after);
    }
    files.push({ path, kind });
  }

  return { root, files, mcpConfigured, tokenSaved };
}