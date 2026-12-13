/**
 * Writes public/samples/visit-qr.png: the follow-up QR of a fictional toddler paper (lib/visit/sample.ts).
 * Runs the generator under vitest, which resolves the "@/" aliases plain node cannot.
 * Run: pnpm sample:visit
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const res = spawnSync(
  "pnpm",
  ["exec", "vitest", "run", "lib/visit/__tests__/sample.test.ts", "--reporter=dot"],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, SAMPLE_VISIT_WRITE: "1" },
  },
);
process.exit(res.status ?? 1);
