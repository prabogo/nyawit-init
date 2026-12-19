import { chmodSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outdir = join(root, "dist");

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

const result = await Bun.build({
  entrypoints: [join(root, "src", "cli.ts")],
  outdir,
  target: "node",
  format: "esm",
  conditions: ["module", "import", "node"],
  banner: "#!/usr/bin/env node",
  sourcemap: "none",
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

chmodSync(join(outdir, "cli.js"), 0o755);
console.log("Built dist/cli.js");