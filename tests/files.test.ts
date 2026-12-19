import { describe, expect, test } from "bun:test";
import {
  BLOCK_END,
  BLOCK_START,
  ensureGitignore,
  mergeJsonObjectAtPath,
  parseJsonc,
  upsertMarkedBlock,
} from "../src/files";

describe("upsertMarkedBlock", () => {
  test("creates a new file with heading and markers", () => {
    const result = upsertMarkedBlock(null, "hello", "# AGENTS");
    expect(result).toBe(`# AGENTS\n\n${BLOCK_START}\nhello\n${BLOCK_END}\n`);
  });

  test("appends to existing content", () => {
    const result = upsertMarkedBlock("# Notes\n\nkeep me\n", "policy", "# X");
    expect(result).toContain("keep me");
    expect(result).toContain(`${BLOCK_START}\npolicy\n${BLOCK_END}`);
  });

  test("replaces an existing block in place", () => {
    const first = upsertMarkedBlock("# AGENTS\n", "old", "# AGENTS");
    const second = upsertMarkedBlock(first, "new", "# AGENTS");
    expect((second.match(/nyawit:spec-to-test(?::v\d+)?:start/g) ?? []).length).toBe(1);
    expect(second).toContain("new");
    expect(second).not.toContain("old");
  });

  test("upgrades a versioned marker", () => {
    const existing = `# X\n\n<!-- nyawit:spec-to-test:v1:start -->\nold\n${BLOCK_END}\n`;
    const result = upsertMarkedBlock(existing, "new", "# X");
    expect(result).not.toContain("old");
    expect(result).toContain("new");
    expect(result).toContain(BLOCK_START);
  });
});

describe("mergeJsonObjectAtPath", () => {
  test("creates nested objects", () => {
    const result = mergeJsonObjectAtPath(null, ["mcpServers", "nyawit"], {
      url: "u",
    });
    expect(parseJsonc(result)).toEqual({
      mcpServers: { nyawit: { url: "u" } },
    });
  });

  test("preserves other servers and comments", () => {
    const existing = `{\n  // keep this comment\n  "mcpServers": { "other": { "url": "x" } }\n}\n`;
    const result = mergeJsonObjectAtPath(
      existing,
      ["mcpServers", "nyawit"],
      { url: "u" },
    );
    expect(result).toContain("// keep this comment");
    expect(parseJsonc(result)).toEqual({
      mcpServers: { other: { url: "x" }, nyawit: { url: "u" } },
    });
  });

  test("shallow merges an existing server entry", () => {
    const existing = `{ "mcpServers": { "nyawit": { "url": "u", "tools": ["*"] } } }\n`;
    const result = mergeJsonObjectAtPath(
      existing,
      ["mcpServers", "nyawit"],
      { type: "http" },
    );
    expect(parseJsonc(result)).toEqual({
      mcpServers: {
        nyawit: { url: "u", tools: ["*"], type: "http" },
      },
    });
  });

  test("seeds a new document", () => {
    const result = mergeJsonObjectAtPath(null, ["a"], { b: 1 }, `{ "seed": true }\n`);
    expect(parseJsonc(result)).toEqual({ seed: true, a: { b: 1 } });
  });
});

describe("ensureGitignore", () => {
  test("creates a .gitignore with the patterns", () => {
    expect(ensureGitignore(null, [".nyawit/"])).toBe(".nyawit/\n");
  });

  test("appends missing patterns and keeps existing entries", () => {
    const result = ensureGitignore("node_modules\n", [".nyawit/"]);
    expect(result).toBe("node_modules\n.nyawit/\n");
  });

  test("is idempotent when every pattern already exists", () => {
    const existing = "node_modules\n.nyawit/\n";
    expect(ensureGitignore(existing, [".nyawit/"])).toBe(existing);
  });
});