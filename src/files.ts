import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  applyEdits,
  modify,
  parse,
  type ParseError,
} from "jsonc-parser/lib/esm/main.js";

export const BLOCK_START = "<!-- nyawit:spec-to-test:v2:start -->";
export const BLOCK_END = "<!-- nyawit:spec-to-test:end -->";

const BLOCK_PATTERN =
  /<!-- nyawit:spec-to-test(?::v\d+)?:start -->[\s\S]*?<!-- nyawit:spec-to-test:end -->/;

export function ensureTrailingNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}

export function renderMarkedBlock(body: string): string {
  return `${BLOCK_START}\n${body.trimEnd()}\n${BLOCK_END}`;
}

export function upsertMarkedBlock(
  existing: string | null,
  body: string,
  heading: string,
): string {
  const block = renderMarkedBlock(body);
  if (existing === null || existing.trim() === "") {
    return `${heading}\n\n${block}\n`;
  }
  if (BLOCK_PATTERN.test(existing)) {
    return ensureTrailingNewline(existing.replace(BLOCK_PATTERN, block));
  }
  return `${existing.replace(/\s+$/, "")}\n\n${block}\n`;
}

export function parseJsonc(text: string): unknown {
  const errors: ParseError[] = [];
  const value = parse(text, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  });
  if (errors.length > 0) {
    throw new Error(`invalid JSON at offset ${errors[0]?.offset ?? 0}`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAtPath(
  value: unknown,
  path: readonly (string | number)[],
): unknown {
  let current: unknown = value;
  for (const key of path) {
    if (!isRecord(current)) {
      return undefined;
    }
    current = current[String(key)];
  }
  return current;
}

export function mergeJsonObjectAtPath(
  existing: string | null,
  path: readonly (string | number)[],
  entry: Record<string, unknown>,
  seed?: string,
  resetKeys: readonly string[] = [],
): string {
  const base =
    existing !== null && existing.trim() !== "" ? existing : (seed ?? "{}\n");
  const current = getAtPath(parseJsonc(base), path);
  const merged: Record<string, unknown> = isRecord(current)
    ? { ...current }
    : {};
  for (const key of resetKeys) {
    delete merged[key];
  }
  Object.assign(merged, entry);
  const edits = modify(base, [...path], merged, {
    formattingOptions: { insertSpaces: true, tabSize: 2 },
  });
  return ensureTrailingNewline(applyEdits(base, edits));
}

export function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: string }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

export function writeText(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
}

export function fileExists(path: string): boolean {
  return existsSync(path);
}

export function ensureGitignore(
  existing: string | null,
  patterns: readonly string[],
): string {
  const base = existing ?? "";
  const lines = base === "" ? [] : base.split(/\r?\n/);
  if (lines.at(-1) === "") {
    lines.pop();
  }
  const present = new Set(lines.map((line) => line.trim()));
  const missing = patterns.filter((pattern) => !present.has(pattern));
  if (missing.length === 0) {
    return base === "" ? "" : ensureTrailingNewline(base);
  }
  const eol = base.includes("\r\n") ? "\r\n" : "\n";
  lines.push(...missing);
  return `${lines.join(eol)}${eol}`;
}