// Line prompts for the interactive CLI. In a terminal, keys are read in raw
// mode so secret prompts (the PIN) don't echo; piped input is read as lines.
import { createInterface } from "node:readline";

/* ---------- piped input ---------- */

const lines: string[] = [];
const waiting: ((line: string | null) => void)[] = [];
let closed = false;
let rl: ReturnType<typeof createInterface> | null = null;

function pipedLine(): Promise<string | null> {
  if (!rl) {
    rl = createInterface({ input: process.stdin, terminal: false });
    rl.on("line", (l) => (waiting.length ? waiting.shift()!(l) : lines.push(l)));
    rl.on("close", () => {
      closed = true;
      for (const w of waiting.splice(0)) w(null);
    });
  }
  const l = lines.shift();
  if (l !== undefined) return Promise.resolve(l);
  if (closed) return Promise.resolve(null);
  return new Promise((r) => waiting.push(r));
}

/* ---------- terminal input ---------- */

function ttyLine(echo: boolean): Promise<string> {
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    const onData = (buf: Buffer) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n") {
          done();
          process.stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          done();
          process.stdout.write("\n");
          return reject(new Error("Cancelled."));
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value && echo) process.stdout.write("\b \b");
          value = value.slice(0, -1);
        } else if (ch >= " ") {
          value += ch;
          if (echo) process.stdout.write(ch);
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function read(question: string, echo: boolean): Promise<string> {
  process.stdout.write(question);
  if (process.stdin.isTTY) return (await ttyLine(echo)).trim();
  const line = await pipedLine();
  if (line === null) throw new Error("Input ended.");
  return line.trim();
}

export const ask = (question: string) => read(question, true);
/** Like `ask`, but typed characters aren't shown. */
export const askSecret = (question: string) => read(question, false);

export function closePrompts() {
  rl?.close();
}
