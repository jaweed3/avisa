import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { AGENT_TOOL_NAMES, HUMAN_ONLY_TOOLS } from "../src/shared/agent-tools";

describe("katalog tool backend", () => {
  test("sinkron dengan tool-specs ai-service", () => {
    const specs = readFileSync(
      new URL("../../ai-service/src/agent/tool-specs.ts", import.meta.url),
      "utf8",
    );
    const entries = [...specs.matchAll(/name: "([^"]+)",\s+authority: "(agent|human)"/g)].map(
      (match) => ({ name: match[1], authority: match[2] }),
    );
    expect(
      entries
        .filter((entry) => entry.authority === "agent")
        .map((entry) => entry.name)
        .sort(),
    ).toEqual([...AGENT_TOOL_NAMES].sort());
    expect(
      entries
        .filter((entry) => entry.authority === "human")
        .map((entry) => entry.name)
        .sort(),
    ).toEqual([...HUMAN_ONLY_TOOLS].sort());
    expect(AGENT_TOOL_NAMES).toHaveLength(22);
    expect(HUMAN_ONLY_TOOLS).toHaveLength(6);
  });
});
