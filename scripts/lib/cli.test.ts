import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "./cli.ts";

describe("parseEnv", () => {
  it("accepts prod and dev", () => {
    expect(parseEnv("prod")).toBe("prod");
    expect(parseEnv("dev")).toBe("dev");
  });

  it("exits on anything else", () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("exit");
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => parseEnv("staging")).toThrow("exit");
    expect(exit).toHaveBeenCalledWith(1);
    exit.mockRestore();
    error.mockRestore();
  });
});
