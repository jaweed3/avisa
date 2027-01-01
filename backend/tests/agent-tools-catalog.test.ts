import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { AGENT_TOOL_NAMES, HUMAN_ONLY_TOOLS } from "../src/shared/agent-tools";

/**
 * Katalog ai-service satu sumber kebenaran: entri agent diturunkan dari
 * definisi tool, entri human eksplisit, urutan katalog di CATALOG_ORDER.
 * Test ini membaca ketiga sumber itu, bukan daftar duplikat di tool-specs.
 */
describe("katalog tool backend", () => {
  test("sinkron dengan katalog ai-service", () => {
    const specs = readFileSync(
      new URL("../../ai-service/src/agent/tool-specs.ts", import.meta.url),
      "utf8",
    );
    const human = [...specs.matchAll(/name: "([^"]+)",\s+authority: "human"/g)].map(
      (match) => match[1]!,
    );
    const orderBlock = specs.match(/const CATALOG_ORDER = \[([\s\S]*?)\] as const;/);
    if (!orderBlock) throw new Error("CATALOG_ORDER tidak ditemukan di tool-specs ai-service");
    const catalog = [...orderBlock[1]!.matchAll(/"([^"]+)"/g)].map((match) => match[1]!);

    const toolsDir = new URL("../../ai-service/src/agent/tools/", import.meta.url);
    const defined = readdirSync(toolsDir)
      .filter((file) => file.endsWith(".ts"))
      .flatMap((file) => [
        ...readFileSync(new URL(file, toolsDir), "utf8").matchAll(/name: "([^"]+)"/g),
      ])
      .map((match) => match[1]!);

    expect(catalog).toHaveLength(28);
    expect(new Set(catalog).size).toBe(28);
    expect([...human].sort()).toEqual([...HUMAN_ONLY_TOOLS].sort());
    expect(catalog.filter((name) => !human.includes(name)).sort()).toEqual(
      [...AGENT_TOOL_NAMES].sort(),
    );
    expect([...defined].sort()).toEqual([...AGENT_TOOL_NAMES].sort());
    expect(AGENT_TOOL_NAMES).toHaveLength(22);
    expect(HUMAN_ONLY_TOOLS).toHaveLength(6);
  });
});
