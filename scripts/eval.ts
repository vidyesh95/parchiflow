/**
 * Golden eval: runs lib/evals (the real engine, verifiers and reducer) under
 * vitest, which resolves the "@/" aliases plain node cannot, and writes
 * data/evals/report.json. Exits non-zero when a hard gate fails.
 * Run: pnpm eval            (local engine only, zero keys)
 *      pnpm eval --gemini   (adds the optional Gemini pass when GEMINI_API_KEY is set)
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(resolve(root, f)); // never overrides vars already set
  } catch {
    /* file absent */
  }
}
const res = spawnSync("pnpm", ["exec", "vitest", "run", "lib/evals", "--reporter=dot"], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    EVAL_WRITE: "1",
    ...(process.argv.includes("--gemini") ? { EVAL_GEMINI: "1" } : {}),
  },
});
process.exit(res.status ?? 1);
