import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { runAgent } from "../src/agent/loop";
import { defineTool } from "../src/agent/registry";
import { FakeLlmClient } from "../src/infra/llm/client";

describe("agent loop", () => {
  test("tool calling jalan dan berhenti saat tidak ada tool call", async () => {
    const echo = defineTool({
      name: "test.echo",
      description: "Echo",
      input: z.object({ text: z.string() }),
      parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      permission: "public",
      sideEffect: "read",
      handler: async (input) => `echo:${input.text}`,
    });
    const llm = new FakeLlmClient((messages, step) =>
      step === 0
        ? { text: "", toolCalls: [{ id: "1", name: "test.echo", arguments: { text: "halo" } }] }
        : { text: `selesai ${messages.at(-1)?.content}`, toolCalls: [] },
    );
    const result = await runAgent("echo halo", [echo], llm, {
      actorId: "test",
      role: "agent",
      runId: crypto.randomUUID(),
    });
    expect(result.text).toContain("echo:halo");
  });

  test("tool tidak dikenal ditolak", async () => {
    const llm = new FakeLlmClient(() => ({
      text: "",
      toolCalls: [{ id: "1", name: "tidak.ada", arguments: {} }],
    }));
    await expect(
      runAgent("x", [], llm, { actorId: "t", role: "agent", runId: crypto.randomUUID() }),
    ).rejects.toThrow("Tool tidak dikenal");
  });
});
