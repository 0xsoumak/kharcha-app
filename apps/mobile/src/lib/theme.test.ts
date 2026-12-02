// The Android palette must match the web's tokens.css exactly.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACCENTS, AMOLED_COLORS, BASE_COLORS } from "./theme";

const css = readFileSync(
  fileURLToPath(new URL("../../../../packages/config/tailwind/tokens.css", import.meta.url).href),
  "utf8",
);

/** `--k-name: #hex` pairs inside the block that starts with `selector {`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block in tokens.css`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--k-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
      m[1]!,
      m[2]!.toLowerCase(),
    ]),
  );
}

const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

describe("theme tokens", () => {
  it("charcoal and status colours match :root", () => {
    const root = block(":root");
    const { accent: _accent, ...rest } = root;
    expect(Object.fromEntries(Object.entries(rest).map(([k, v]) => [camel(k), v]))).toEqual(
      BASE_COLORS,
    );
  });

  it("AMOLED overrides match", () => {
    expect(block(':root[data-theme="amoled"]')).toEqual(AMOLED_COLORS);
  });

  it("every accent matches", () => {
    for (const a of ACCENTS) {
      expect(block(`:root[data-accent="${a.id}"]`)).toEqual({ accent: a.swatch });
    }
  });
});
