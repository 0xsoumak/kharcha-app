/* global document -- page.evaluate() runs in the browser */
// Renders every app icon from one design: the "K." monogram in Bricolage
// Grotesque ExtraBold, ink on charcoal with the lime accent dot. Writes the web
// icons (apps/web/public) and the Android ones (apps/mobile/assets).
// Run after changing the mark: pnpm --filter @kharcha/web icons
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const WEB = join(ROOT, "apps/web/public");
const MOBILE = join(ROOT, "apps/mobile/assets");

// Same values as packages/config/tailwind/tokens.css (default theme + accent).
const BG = "#121212";
const INK = "#f4f4f1";
const ACCENT = "#c8f04a";

const font = readFileSync(
  join(
    dirname(require.resolve("@fontsource-variable/bricolage-grotesque/package.json")),
    "files/bricolage-grotesque-latin-standard-normal.woff2",
  ),
).toString("base64");

/**
 * Each icon: canvas size, background (null = transparent), corner radius as a
 * share of the size, how tall the K is as a share of the size, and colours.
 */
const ICONS = [
  // Web
  { out: [WEB, "favicon-48.png"], size: 48, bg: BG, radius: 0.22, k: 0.62 },
  { out: [WEB, "icon-192.png"], size: 192, bg: BG, radius: 0.22, k: 0.54 },
  { out: [WEB, "icon-512.png"], size: 512, bg: BG, radius: 0.22, k: 0.54 },
  // Maskable: full bleed, mark inside the 80 % safe circle.
  { out: [WEB, "icon-maskable-512.png"], size: 512, bg: BG, radius: 0, k: 0.42 },
  // iOS rounds its own corners.
  { out: [WEB, "apple-touch-icon.png"], size: 180, bg: BG, radius: 0, k: 0.52 },
  // Android
  { out: [MOBILE, "icon.png"], size: 1024, bg: BG, radius: 0, k: 0.52 },
  // Adaptive icon foreground: the launcher masks to the middle 66 %.
  { out: [MOBILE, "adaptive-icon.png"], size: 1024, bg: null, radius: 0, k: 0.34 },
  // Android 13 themed icons: one colour, the launcher tints it.
  {
    out: [MOBILE, "monochrome-icon.png"],
    size: 1024,
    bg: null,
    radius: 0,
    k: 0.34,
    ink: "#ffffff",
    dot: "#ffffff",
  },
  { out: [MOBILE, "splash-icon.png"], size: 1024, bg: null, radius: 0, k: 0.56 },
];

const page = await (await chromium.launch()).newPage();
await page.setContent(
  `<style>@font-face{font-family:Brico;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:200 800}</style>`,
);

for (const icon of ICONS) {
  const dataUrl = await page.evaluate(
    async ({ size, bg, radius, k, ink, dot }) => {
      const family = '"Brico"';
      await document.fonts.load(`800 100px ${family}`);
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const g = c.getContext("2d");

      if (bg) {
        g.fillStyle = bg;
        g.beginPath();
        g.roundRect(0, 0, size, size, radius * size);
        g.fill();
      }

      // Size the font so the K's ink (not its em box) is k × size tall.
      g.font = `800 100px ${family}`;
      const kBox = g.measureText("K");
      const px = (k * size * 100) / (kBox.actualBoundingBoxAscent + kBox.actualBoundingBoxDescent);
      g.font = `800 ${px}px ${family}`;
      g.textBaseline = "alphabetic";

      // Centre "K." by its ink box; the dot tucks in a little (tight kerning).
      const K = g.measureText("K");
      const D = g.measureText(".");
      const tuck = px * 0.02;
      const left = -K.actualBoundingBoxLeft;
      const right = K.width - tuck + D.actualBoundingBoxRight;
      const x = (size - (right - left)) / 2 - left;
      const y = (size + K.actualBoundingBoxAscent - K.actualBoundingBoxDescent) / 2;

      g.fillStyle = ink;
      g.fillText("K", x, y);
      g.fillStyle = dot;
      g.fillText(".", x + K.width - tuck, y);
      return c.toDataURL("image/png");
    },
    { ink: INK, dot: ACCENT, ...icon, out: undefined },
  );
  const file = join(...icon.out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(dataUrl.split(",")[1], "base64"));
  console.log(`${icon.size}px  ${file.slice(ROOT.length)}`);
}

await page.context().browser().close();
