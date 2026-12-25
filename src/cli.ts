import { join } from "node:path";
import { AGENTS, agentById, detectAgents, isAgentId } from "./agents";
import { BLOCK_START, readText } from "./files";
import { runInit, type InitReport } from "./init";
import { checkMcp, checkMcpContracts, normalizeMcpUrl } from "./mcp-client";
import {
  askHidden,
  askLine,
  chooseMany,
  confirm,
  type Choice,
} from "./prompts";
import type { AgentId, McpSettings } from "./types";

const VERSION = "0.1.0";
const DEFAULT_MCP_URL = "http://localhost:8080/mcp";
const POLICY_PATH = "docs/agent/spec-to-test-policy.md";
const MCP_DOC_PATH = "docs/agent/nyawit-mcp.md";
const CONTRACTS_DOC_PATH = "docs/agent/contracts.md";

interface ParsedArgs {
  command: string;
  agents: string[];
  mcpUrl?: string;
  mcpToken?: string;
  noMcp: boolean;
  yes: boolean;
  dryRun: boolean;
  help: boolean;
  version: boolean;
}

function parseList(value: string): string[] {
  return value.split(/[,\s]+/).filter(Boolean);
}

function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    command: "init",
    agents: [],
    noMcp: false,
    yes: false,
    dryRun: false,
    help: false,
    version: false,
  };
  const rest = [...argv];
  const first = rest[0];
  if (first !== undefined && !first.startsWith("-")) {
    parsed.command = first;
    rest.shift();
  }
  for (let i = 0; i < rest.length; i += 1) {
    const raw = rest[i];
    if (raw === undefined) {
      continue;
    }
    const eq = raw.indexOf("=");
    const name = eq === -1 ? raw : raw.slice(0, eq);
    const inline: string | undefined = eq === -1 ? undefined : raw.slice(eq + 1);
    const value = (): string | undefined => {
      if (inline !== undefined) {
        return inline;
      }
      const candidate = rest[i + 1];
      if (candidate === undefined || candidate.startsWith("-")) {
        return undefined;
      }
      i += 1;
      return candidate;
    };
    switch (name) {
      case "--agents":
        parseList(value() ?? "").forEach((id) => parsed.agents.push(id));
        break;
      case "--mcp-url":
        parsed.mcpUrl = value();
        break;
      case "--mcp-token":
        parsed.mcpToken = value();
        break;
      case "--no-mcp":
        parsed.noMcp = true;
        break;
      case "--yes":
      case "-y":
        parsed.yes = true;
        break;
      case "--dry-run":
        parsed.dryRun = true;
        break;
      case "--help":
      case "-h":
        parsed.help = true;
        break;
      case "--version":
      case "-v":
        parsed.version = true;
        break;
      default:
        if (raw.startsWith("-")) {
          throw new Error(`Unknown option: ${raw}`);
        }
    }
  }
  return parsed;
}

function printHelp(): void {
  console.log(`Usage: nyawit-init [command] [options]

Commands:
  init    Inject the spec-to-test context and optionally connect Nyawit MCP (default)
  mcp     Add or refresh the Nyawit MCP configuration
  doctor  Check the installed context and MCP connectivity

Options:
  --agents <list>      Agent ids: opencode, copilot, antigravity, claude-code, cursor
  --mcp-url <url>      Backend URL or /mcp endpoint (default ${DEFAULT_MCP_URL})
  --mcp-token <token>  Token stored in the local agent config; prompted when omitted
  --no-mcp             Skip the MCP step
  --yes, -y            Non-interactive defaults
  --dry-run            Show the plan without writing files
  --help, -h           Show this help
  --version, -v        Print the version`);
}

async function resolveMcp(
  args: ParsedArgs,
  interactive: boolean,
): Promise<McpSettings | undefined> {
  if (args.noMcp) {
    return undefined;
  }
  const explicit =
    args.command === "mcp" ||
    args.mcpUrl !== undefined ||
    args.mcpToken !== undefined;
  if (!explicit) {
    if (!interactive) {
      return undefined;
    }
    const wants = await confirm(
      "Connect the Nyawit MCP for a better experience?",
      true,
    );
    if (!wants) {
      return undefined;
    }
  }

  let url = args.mcpUrl;
  if (url === undefined) {
    const answer = interactive
      ? await askLine(`MCP URL [${DEFAULT_MCP_URL}]: `)
      : "";
    url = answer === "" ? DEFAULT_MCP_URL : answer;
  }

  let token = args.mcpToken;
  if ((token === undefined || token === "") && interactive) {
    token = await askHidden(
      "MCP token (stored in the gitignored agent config, input hidden): ",
    );
  }
  if (token === undefined || token === "") {
    if (args.command === "mcp") {
      throw new Error("MCP token required; pass --mcp-token");
    }
    console.log("No MCP token provided; skipping the MCP configuration.");
    return undefined;
  }

  const normalized = normalizeMcpUrl(url);
  const check = await checkMcp({ url: normalized, token });
  if (check.ok) {
    console.log(`MCP check: ${check.message}`);
  } else {
    console.error(`MCP check failed: ${check.message}`);
    if (interactive) {
      const save = await confirm("Save the MCP configuration anyway?", false);
      if (!save) {
        return undefined;
      }
    } else {
      throw new Error("MCP check failed; rerun with a valid --mcp-token");
    }
  }

  return { url: normalized, token };
}

async function runCli(root: string, args: ParsedArgs): Promise<number> {
  const interactive = process.stdin.isTTY === true && !args.yes;
  const detected = detectAgents(root);
  let agents: AgentId[];
  if (args.agents.length > 0) {
    agents = args.agents.map((id) => {
      if (!isAgentId(id)) {
        throw new Error(`Unknown agent: ${id}`);
      }
      return id;
    });
  } else if (interactive) {
    const choices: Choice[] = AGENTS.map((agent) => ({
      id: agent.id,
      label: agent.name,
    }));
    const picked = await chooseMany(
      "Which AI coding agents should use this repository?",
      choices,
    );
    if (picked.length === 0) {
      console.error("No agents selected.");
      return 1;
    }
    agents = picked.filter(isAgentId);
  } else {
    agents = detected;
    if (agents.length === 0) {
      throw new Error("No agents selected and none detected. Pass --agents.");
    }
  }

  const mcp = await resolveMcp(args, interactive);
  const report = await runInit({ cwd: root, agents, mcp, dryRun: args.dryRun });
  printReport(report, args);
  return 0;
}

const ACTION_LABELS: Record<InitReport["files"][number]["kind"], string> = {
  created: "create",
  updated: "update",
  unchanged: "keep  ",
};

function printReport(report: InitReport, args: ParsedArgs): void {
  console.log("");
  console.log(
    `Nyawit spec-to-test context ${report.mcpConfigured ? "with MCP" : "without MCP"} in ${report.root}`,
  );
  for (const file of report.files) {
    console.log(`  ${ACTION_LABELS[file.kind]} ${file.path}`);
  }
  if (args.dryRun) {
    console.log("\nDry run: no files were written.");
  }
  console.log("\nNext:");
  console.log("  - Review the changes: git diff");
  if (report.mcpConfigured) {
    if (report.tokenSaved) {
      console.log(
        "  - MCP token saved in the agent config (gitignored, never committed)",
      );
    } else {
      console.log(
        "  - An MCP config already exists; rerun with --mcp-token to refresh it",
      );
    }
  } else {
    console.log(
      "  - Optional: bunx nyawit-init mcp --mcp-token nyawit_mcp_...",
    );
  }
  console.log(
    "  - Ask your agent to draft the contract and request review, then stop",
  );
  console.log(
    "  - Review the contract before implementation, then work contract -> spec -> RED -> GREEN -> REFACTOR.",
  );
}

async function doctor(root: string, args: ParsedArgs): Promise<number> {
  const selected =
    args.agents.length > 0 ? args.agents.filter(isAgentId) : detectAgents(root);
  const agents = selected.length > 0 ? selected : AGENTS.map((agent) => agent.id);
  let healthy = true;
  console.log(`Nyawit doctor in ${root}`);
  for (const path of [POLICY_PATH, MCP_DOC_PATH, CONTRACTS_DOC_PATH]) {
    const text = readText(join(root, path));
    const ok =
      text !== null &&
      text.trim() !== "" &&
      (path !== CONTRACTS_DOC_PATH || /three steps/i.test(text));
    healthy = healthy && ok;
    console.log(`  ${ok ? "ok  " : "miss"} ${path}`);
  }
  const reported = new Set<string>();
  for (const id of agents) {
    const agent = agentById(id);
    if (!agent) {
      continue;
    }
    for (const target of agent.instructions) {
      if (reported.has(target.path)) {
        continue;
      }
      reported.add(target.path);
      const text = readText(join(root, target.path));
      const ok = text !== null && text.includes(BLOCK_START);
      healthy = healthy && ok;
      console.log(`  ${ok ? "ok  " : "miss"} ${target.path}`);
    }
  }
  if (args.mcpUrl === undefined) {
    console.log("  skip MCP (pass --mcp-url to test connectivity)");
  } else {
    const token = args.mcpToken ?? process.env.NYAWIT_MCP_TOKEN;
    if (token === undefined || token === "") {
      console.log("  skip MCP (pass --mcp-token to test connectivity)");
    } else {
      const check = await checkMcp({ url: args.mcpUrl, token });
      healthy = healthy && check.ok;
      console.log(`  ${check.ok ? "ok  " : "fail"} MCP: ${check.message}`);
      if (check.ok) {
        const coverage = await checkMcpContracts({ url: args.mcpUrl, token });
        const required = [
          "create_contract",
          "request_contract_review",
          "get_contract",
          "list_contracts",
          "get_contract_diff",
        ];
        const missingTools = required.filter((name) => !coverage.tools.includes(name));
        const toolsOk = coverage.ok && missingTools.length === 0;
        healthy = healthy && toolsOk;
        console.log(
          `  ${toolsOk ? "ok  " : "warn"} contract tools: ${
            toolsOk
              ? "present"
              : missingTools.length > 0
                ? `missing ${missingTools.join(", ")}`
                : coverage.message
          }`,
        );
        for (const spec of coverage.missingContracts) {
          console.log(`  warn ${spec} has no approved contract`);
        }
        for (const note of coverage.rejectedContracts) {
          console.log(
            `  note ${note.label} was rejected${note.comment !== null ? `: ${note.comment}` : ""}`,
          );
        }
      }
    }
  }
  return healthy ? 0 : 1;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(): Promise<number> {
  let args: ParsedArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(messageOf(error));
    return 2;
  }
  if (args.version) {
    console.log(VERSION);
    return 0;
  }
  if (args.help) {
    printHelp();
    return 0;
  }
  const root = process.cwd();
  if (args.command === "doctor") {
    return doctor(root, args);
  }
  if (args.command !== "init" && args.command !== "mcp") {
    console.error(`Unknown command: ${args.command}`);
    printHelp();
    return 2;
  }
  try {
    return await runCli(root, args);
  } catch (error) {
    console.error(`Error: ${messageOf(error)}`);
    return 1;
  }
}

process.exitCode = await main();