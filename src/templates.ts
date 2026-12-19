import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function loadTemplate(name: string): Promise<string> {
  return readFile(join(packageRoot, "templates", name), "utf8");
}