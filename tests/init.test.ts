import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/init";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nyawit-init-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("runInit", () => {
  test("writes the policy, MCP doc and instruction blocks", async () => {
    const report = await runInit({
      cwd: dir,
      agents: ["opencode", "claude-code"],
    });
    expect(report.mcpConfigured).toBe(false);
    expect(existsSync(join(dir, "docs/agent/spec-to-test-policy.md"))).toBe(true);
    expect(existsSync(join(dir, "docs/agent/nyawit-mcp.md"))).toBe(true);
    expect(existsSync(join(dir, "docs/agent/contracts.md"))).toBe(true);
    const agents = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(agents).toContain("nyawit:spec-to-test:v2:start");
    expect(agents).toContain("nyawit-init mcp");
    expect(agents).toContain("verify_change");
    expect(agents).toContain("create the contract");
    expect(agents).toContain("A human signs it off");
    expect(agents).toContain("approved_digest");
    const contractsDoc = readFileSync(join(dir, "docs/agent/contracts.md"), "utf8");
    expect(contractsDoc).toContain("three steps");
    const mcpDoc = readFileSync(join(dir, "docs/agent/nyawit-mcp.md"), "utf8");
    expect(mcpDoc).toContain("verify_change");
    expect(mcpDoc).not.toContain("start_test_cycle");
    expect(mcpDoc.split("\n").length).toBeLessThan(90);
    const policy = readFileSync(
      join(dir, "docs/agent/spec-to-test-policy.md"),
      "utf8",
    );
    expect(policy).toContain("RED");
    expect(policy).toContain("verify_change");
    expect(policy.split("\n").length).toBeLessThan(110);
    expect(agents.split("\n").length).toBeLessThan(30);
    const claude = readFileSync(join(dir, "CLAUDE.md"), "utf8");
    expect(claude).toContain("nyawit:spec-to-test:v2:start");
  });

  test("is idempotent", async () => {
    await runInit({ cwd: dir, agents: ["opencode"] });
    const first = readFileSync(join(dir, "AGENTS.md"), "utf8");
    const report = await runInit({ cwd: dir, agents: ["opencode"] });
    const second = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(second).toBe(first);
    expect(report.files.every((file) => file.kind === "unchanged")).toBe(true);
  });

  test("preserves existing instruction content", async () => {
    writeFileSync(join(dir, "AGENTS.md"), "# House rules\n\nDo not break this.\n");
    await runInit({ cwd: dir, agents: ["opencode"] });
    const text = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(text).toContain("Do not break this.");
    expect(text).toContain("nyawit:spec-to-test:v2:start");
  });

  test("embeds the token and gitignores the config files", async () => {
    const report = await runInit({
      cwd: dir,
      agents: ["opencode", "copilot"],
      mcp: { url: "http://localhost:8080/mcp", token: "nyawit_mcp_secret" },
    });
    expect(report.mcpConfigured).toBe(true);
    expect(report.tokenSaved).toBe(true);
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toContain("optional");
    expect(readFileSync(join(dir, "opencode.jsonc"), "utf8")).toContain(
      "Bearer nyawit_mcp_secret",
    );
    expect(readFileSync(join(dir, ".mcp.json"), "utf8")).toContain(
      "Bearer nyawit_mcp_secret",
    );
    const ignore = readFileSync(join(dir, ".gitignore"), "utf8");
    expect(ignore).toContain("opencode.jsonc");
    expect(ignore).toContain(".mcp.json");
  });

  test("detects an existing MCP config", async () => {
    await runInit({
      cwd: dir,
      agents: ["copilot"],
      mcp: { url: "http://localhost:8080/mcp", token: "nyawit_mcp_secret" },
    });
    const report = await runInit({ cwd: dir, agents: ["copilot"] });
    expect(report.mcpConfigured).toBe(true);
    expect(report.tokenSaved).toBe(false);
  });

  test("dry run writes nothing", async () => {
    const report = await runInit({
      cwd: dir,
      agents: ["opencode"],
      mcp: { url: "http://localhost:8080/mcp", token: "nyawit_mcp_secret" },
      dryRun: true,
    });
    expect(report.files.some((file) => file.kind === "created")).toBe(true);
    expect(existsSync(join(dir, "AGENTS.md"))).toBe(false);
    expect(existsSync(join(dir, "opencode.jsonc"))).toBe(false);
    expect(existsSync(join(dir, ".gitignore"))).toBe(false);
    expect(existsSync(join(dir, "docs"))).toBe(false);
  });

  test("stores the token only in gitignored config files", async () => {
    const report = await runInit({
      cwd: dir,
      agents: ["opencode", "claude-code"],
      mcp: { url: "http://localhost:8080/mcp", token: "nyawit_mcp_secret" },
    });
    expect(report.files.some((file) => file.path === ".nyawit/mcp-token")).toBe(
      false,
    );
    expect(existsSync(join(dir, ".nyawit"))).toBe(false);
    expect(existsSync(join(dir, ".env"))).toBe(false);
    const opencode = readFileSync(join(dir, "opencode.jsonc"), "utf8");
    expect(opencode).toContain("Bearer nyawit_mcp_secret");
    const claude = readFileSync(join(dir, ".mcp.json"), "utf8");
    expect(claude).toContain("Bearer nyawit_mcp_secret");
    const ignore = readFileSync(join(dir, ".gitignore"), "utf8");
    expect(ignore).toContain("opencode.jsonc");
    expect(ignore).toContain(".mcp.json");
  });

  test("leaves an existing .env untouched and appends to .gitignore", async () => {
    writeFileSync(join(dir, ".env"), "APP_ENV=local\n");
    writeFileSync(join(dir, ".gitignore"), "node_modules\n");
    const report = await runInit({
      cwd: dir,
      agents: ["opencode"],
      mcp: { url: "http://localhost:8080/mcp", token: "nyawit_mcp_secret" },
    });
    expect(report.files.some((file) => file.path === ".env")).toBe(false);
    expect(readFileSync(join(dir, ".env"), "utf8")).toBe("APP_ENV=local\n");
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe(
      "node_modules\nopencode.jsonc\n",
    );
  });

  test("upgrades a v1 instruction block to v2", async () => {
    writeFileSync(
      join(dir, "AGENTS.md"),
      "# AGENTS\n\n<!-- nyawit:spec-to-test:v1:start -->\nold policy\n<!-- nyawit:spec-to-test:end -->\n",
    );
    await runInit({ cwd: dir, agents: ["opencode"] });
    const text = readFileSync(join(dir, "AGENTS.md"), "utf8");
    expect(text).not.toContain("old policy");
    expect(text).not.toContain("nyawit:spec-to-test:v1:start");
    expect(text).toContain("nyawit:spec-to-test:v2:start");
    expect(text).toContain("approved_digest");
  });
});