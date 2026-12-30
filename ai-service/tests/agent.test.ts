import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { runAgent } from "../src/agent/loop";
import { defineTool } from "../src/agent/registry";
import { FakeLlmClient } from "../src/llm/client";
import { ValidationError } from "../src/shared/errors";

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

  test("tool tidak dikenal jadi umpan balik guardrail, run tidak jatuh", async () => {
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? { text: "", toolCalls: [{ id: "1", name: "allocation.approve", arguments: {} }] }
        : { text: "tidak bisa approve, itu keputusan manusia", toolCalls: [] },
    );
    const result = await runAgent("approve sendiri", [], llm, {
      actorId: "t",
      role: "agent",
      runId: crypto.randomUUID(),
    });
    expect(result.text).toContain("keputusan manusia");
  });
});

describe("agent loop memulihkan error tool", () => {
  test("error domain dikembalikan ke model untuk diperbaiki, bukan menjatuhkan run", async () => {
    let attempts = 0;
    const respond = defineTool({
      name: "test.respond",
      description: "Respond",
      input: z.object({ action: z.string() }),
      parameters: {
        type: "object",
        properties: { action: { type: "string" } },
        required: ["action"],
      },
      permission: "public",
      sideEffect: "write",
      handler: async (input) => {
        attempts += 1;
        if (input.action !== "negotiate") {
          throw new ValidationError("Pakai action negotiate untuk usul harga baru.");
        }
        return "nego tercatat";
      },
    });
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            toolCalls: [{ id: "1", name: "test.respond", arguments: { action: "accept" } }],
          }
        : {
            text: "",
            toolCalls: [{ id: "2", name: "test.respond", arguments: { action: "negotiate" } }],
          },
    );
    const result = await runAgent(
      "catat nego",
      [respond],
      llm,
      { actorId: "test", role: "agent", runId: crypto.randomUUID() },
      { tasks: [{ label: "Catat nego", tool: "test.respond" }] },
    );
    expect(attempts).toBe(2);
    expect(result.tasks[0]?.status).toBe("done");
  });
});
