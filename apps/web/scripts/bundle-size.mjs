// Fails if the web build's JavaScript grows past its budget (gzip bytes).
// Run after `pnpm build`. Raise a budget on purpose, never to make CI pass.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const TOTAL_BUDGET = 400_000; // every chunk; today ≈ 350 kB
const CHUNK_BUDGET = 100_000; // any single chunk; today the largest is ≈ 70 kB

const dir = fileURLToPath(new URL("../build/client/assets/", import.meta.url));
const chunks = readdirSync(dir)
  .filter((f) => f.endsWith(".js"))
  .map((f) => ({ f, gz: gzipSync(readFileSync(join(dir, f))).length }))
  .sort((a, b) => b.gz - a.gz);

const kb = (n) => `${(n / 1000).toFixed(1)} kB`;
const total = chunks.reduce((s, c) => s + c.gz, 0);
for (const c of chunks.slice(0, 5)) console.log(`${kb(c.gz).padStart(9)}  ${c.f}`);
console.log(`${kb(total).padStart(9)}  total (gzip), budget ${kb(TOTAL_BUDGET)}`);

const big = chunks.filter((c) => c.gz > CHUNK_BUDGET);
if (total > TOTAL_BUDGET || big.length > 0) {
  for (const c of big)
    console.error(`${c.f} is ${kb(c.gz)}, over the ${kb(CHUNK_BUDGET)} chunk budget`);
  if (total > TOTAL_BUDGET)
    console.error(`Total ${kb(total)} is over the ${kb(TOTAL_BUDGET)} budget`);
  process.exit(1);
}
