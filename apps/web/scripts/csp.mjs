// Post-build: adds a Content-Security-Policy to build/client/_headers. React
// Router's SPA index.html bootstraps with inline scripts whose contents change
// every build, so they're allowed by hash rather than with 'unsafe-inline'.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const client = (f) => fileURLToPath(new URL(`../build/client/${f}`, import.meta.url));
const html = readFileSync(client("index.html"), "utf8");

const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map(([, body]) => body)
  .filter((body) => body.trim())
  .map((body) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`);

const csp = [
  "default-src 'self'",
  `script-src 'self' ${hashes.join(" ")}`,
  // Motion and Base UI set element styles at runtime.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const file = client("_headers");
const headers = readFileSync(file, "utf8");
if (!headers.includes("\n/*\n")) throw new Error("_headers has no /* block to add the CSP to");
writeFileSync(file, headers.replace("\n/*\n", `\n/*\n  Content-Security-Policy: ${csp}\n`));
console.log(`CSP added with ${hashes.length} inline script hash(es)`);
