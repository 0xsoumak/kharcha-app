// pnpm kharcha:changelog — writes CHANGELOG.md from conventional commits,
// one section per `v*` tag (newest first) plus "Unreleased" for commits since.
// To release: `git tag v1.0.0`, then run this and commit the result.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

const GROUPS: [type: string, title: string][] = [
  ["feat", "Features"],
  ["fix", "Fixes"],
  ["perf", "Performance"],
  ["refactor", "Changes"],
  ["docs", "Docs"],
];
const SKIP = new Set(["chore", "ci", "test", "style", "build"]);
const HEADER = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/;

/** One release's commits, grouped, as Markdown (or "" when nothing user-facing). */
function section(range: string): string {
  const log = git("log", range, "--no-merges", "--format=%h%x09%s");
  const groups = new Map<string, string[]>();
  for (const line of log ? log.split("\n") : []) {
    const [hash, subject = ""] = line.split("\t");
    const m = HEADER.exec(subject);
    if (!m) continue;
    const [, type = "", scope, breaking, text] = m;
    if (SKIP.has(type) && !breaking) continue;
    const group = breaking ? "Breaking" : (GROUPS.find(([t]) => t === type)?.[1] ?? "Changes");
    const item = `- ${scope ? `**${scope}:** ` : ""}${text} (${hash})`;
    groups.set(group, [...(groups.get(group) ?? []), item]);
  }
  const order = ["Breaking", ...GROUPS.map(([, title]) => title)];
  return order
    .filter((g) => groups.has(g))
    .map((g) => `### ${g}\n\n${groups.get(g)!.join("\n")}`)
    .join("\n\n");
}

const tags = git("tag", "--list", "v*", "--sort=-creatordate").split("\n").filter(Boolean);
const parts: string[] = [];

const unreleased = section(tags[0] ? `${tags[0]}..HEAD` : "HEAD");
if (unreleased) parts.push(`## Unreleased\n\n${unreleased}`);
tags.forEach((tag, i) => {
  const prev = tags[i + 1];
  const date = git("log", "-1", "--format=%cs", tag);
  const body = section(prev ? `${prev}..${tag}` : tag);
  parts.push(`## ${tag} (${date})\n\n${body || "_No user-facing changes._"}`);
});

writeFileSync(
  join(ROOT, "CHANGELOG.md"),
  `# Changelog\n\nGenerated from commit messages by \`pnpm kharcha:changelog\`.\n\n${parts.join("\n\n")}\n`,
);
console.log(`CHANGELOG.md: ${tags.length} release(s)${unreleased ? " + unreleased" : ""}`);
