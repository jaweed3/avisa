import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { runAgent } from "../src/agent/loop";
import { defineTool, toolsForAgent, type RegisteredTool } from "../src/agent/registry";
import { trace } from "../src/agent/trace";
import { createApp } from "../src/app";
import { AppError } from "../src/shared/errors";
import { FakeLlmClient } from "../src/llm/client";
import { assertSafeRuntimeConfig } from "../src/config/env";

const objParams = { type: "object", properties: {}, additionalProperties: false };
const ctx = () => ({ actorId: "user-1", role: "pelelang" as const, runId: crypto.randomUUID() });

function readTool(counter: { n: number }): RegisteredTool {
  return defineTool({
    name: "test.read",
    description: "baca",
    input: z.object({ q: z.string() }).strict(),
    parameters: objParams,
    permission: "public",
    authority: "agent",
    sideEffect: "read",
    handler: async (input) => {
      counter.n += 1;
      return `data:${input.q}`;
    },
  });
}

describe("batas keras run agent", () => {
  test("tool keputusan manusia ditolak walau dipanggil langsung", async () => {
    let called = 0;
    const humanTool: RegisteredTool = defineTool({
      name: "test.approve",
      description: "approval",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "pelelang",
      authority: "human",
      sideEffect: "external",
      handler: async () => {
        called += 1;
        return "approved";
      },
    });
    const runId = crypto.randomUUID();
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? { text: "", toolCalls: [{ id: "1", name: "test.approve", arguments: {} }] }
        : { text: "selesai", toolCalls: [] },
    );
    const result = await runAgent(
      "approve sendiri",
      [humanTool],
      llm,
      { ...ctx(), runId },
      { tasks: [] },
    );
    expect(called).toBe(0);
    expect(result.text).toBe("selesai");
    const run = trace.getRun(runId);
    const rejected = (run?.trace ?? []).find(
      (item) => item.tool === "test.approve" && item.output.includes("keputusan manusia"),
    );
    expect(rejected).toBeDefined();
    expect(rejected?.kind).toBe("guardrail");
    expect(rejected?.errorCode).toBe("HUMAN_ONLY_TOOL");
  });

  test("batas panggilan tool per run dihormati", async () => {
    const counter = { n: 0 };
    const number = { step: 0 };
    const writer = defineTool({
      name: "test.write",
      description: "tulis",
      input: z.object({ value: z.string() }).strict(),
      parameters: objParams,
      permission: "public",
      authority: "agent",
      sideEffect: "write",
      handler: async (input) => {
        counter.n += 1;
        return `ok:${input.value}`;
      },
    });
    const llm = new FakeLlmClient(() => {
      number.step += 1;
      return {
        text: "",
        toolCalls: [
          {
            id: String(number.step),
            name: "test.write",
            arguments: { value: String(number.step) },
          },
        ],
      };
    });
    const original = process.env.AGENT_MAX_TOOL_CALLS;
    process.env.AGENT_MAX_TOOL_CALLS = "2";
    try {
      await expect(runAgent("tulis terus", [writer], llm, ctx())).rejects.toThrow(
        /batas 2 panggilan tool/,
      );
      expect(counter.n).toBe(2);
    } finally {
      if (original === undefined) delete process.env.AGENT_MAX_TOOL_CALLS;
      else process.env.AGENT_MAX_TOOL_CALLS = original;
    }
  });

  test("maksimal 4 tool call per langkah, sisanya dipotong", async () => {
    const counter = { n: 0 };
    const tool = readTool(counter);
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            toolCalls: [
              { id: "1", name: "test.read", arguments: { q: "a" } },
              { id: "2", name: "test.read", arguments: { q: "b" } },
              { id: "3", name: "test.read", arguments: { q: "c" } },
              { id: "4", name: "test.read", arguments: { q: "d" } },
              { id: "5", name: "test.read", arguments: { q: "e" } },
              { id: "6", name: "test.read", arguments: { q: "f" } },
            ],
          }
        : { text: "selesai", toolCalls: [] },
    );
    const result = await runAgent("baca banyak", [tool], llm, ctx());
    expect(counter.n).toBe(4);
    expect(result.text).toBe("selesai");
  });

  test("budget token per run menghentikan loop", async () => {
    const llm = new FakeLlmClient(() => ({
      text: "selesai",
      toolCalls: [],
      usage: { inputTokens: 700, outputTokens: 600 },
    }));
    const original = process.env.AGENT_MAX_TOKENS_PER_RUN;
    process.env.AGENT_MAX_TOKENS_PER_RUN = "1000";
    try {
      await expect(runAgent("boros", [], llm, ctx())).rejects.toBeInstanceOf(AppError);
    } finally {
      if (original === undefined) delete process.env.AGENT_MAX_TOKENS_PER_RUN;
      else process.env.AGENT_MAX_TOKENS_PER_RUN = original;
    }
  });

  test("read tool identik selalu membaca ulang, state bisa berubah di belakang agent", async () => {
    const counter = { n: 0 };
    const tool = readTool(counter);
    const runId = crypto.randomUUID();
    const llm = new FakeLlmClient((_messages, step) =>
      step <= 1
        ? {
            text: "",
            toolCalls: [{ id: String(step), name: "test.read", arguments: { q: "same" } }],
          }
        : { text: "selesai", toolCalls: [] },
    );
    const result = await runAgent("baca dua kali", [tool], llm, { ...ctx(), runId });
    expect(counter.n).toBe(2);
    expect(result.text).toBe("selesai");
    const run = trace.getRun(runId);
    const outputs = (run?.trace ?? [])
      .filter((item) => item.tool === "test.read")
      .map((item) => item.output);
    expect(outputs).toHaveLength(2);
    expect(outputs[1]).not.toContain("cache");
  });

  test("output tool dipotong sebelum masuk konteks model", async () => {
    const big = defineTool({
      name: "test.big",
      description: "besar",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "public",
      authority: "agent",
      sideEffect: "read",
      handler: async () => "x".repeat(10_000),
    });
    let seenContent = "";
    const llm = new FakeLlmClient((messages, step) => {
      if (step === 0)
        return { text: "", toolCalls: [{ id: "1", name: "test.big", arguments: {} }] };
      seenContent = messages.find((m) => m.role === "tool")?.content ?? "";
      return { text: "selesai", toolCalls: [] };
    });
    await runAgent("baca besar", [big], llm, ctx());
    expect(seenContent.length).toBeLessThan(4_500);
    expect(seenContent).toContain("terpotong");
    expect(seenContent.startsWith("<tool_output>")).toBe(true);
  });

  test("toolsForAgent membuang tool authority human", () => {
    const agentTool: RegisteredTool = defineTool({
      name: "a.read",
      description: "baca",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "public",
      authority: "agent",
      sideEffect: "read",
      handler: async () => "ok",
    });
    const humanTool: RegisteredTool = defineTool({
      name: "h.approve",
      description: "approve",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "pelelang",
      authority: "human",
      sideEffect: "external",
      handler: async () => "ok",
    });
    expect(toolsForAgent([agentTool, humanTool]).map((tool) => tool.name)).toEqual(["a.read"]);
  });
});

describe("validasi input & konfigurasi ai-service", () => {
  test("goal terlalu panjang ditolak 400", async () => {
    const app = createApp();
    const res = await app.handle(
      new Request("http://localhost/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ goal: "x".repeat(3000), role: "pelelang", actor_id: "u1" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
  });

  test("audio dengan tipe tidak didukung ditolak AUDIO_INVALID", async () => {
    const app = createApp();
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "note.txt", { type: "text/plain" }));
    const res = await app.handle(
      new Request("http://localhost/intake/audio", { method: "POST", body: form }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("AUDIO_INVALID");
  });

  test("assertSafeRuntimeConfig menolak produksi tanpa AI_SERVICE_KEY kuat", () => {
    expect(() => assertSafeRuntimeConfig({ NODE_ENV: "production", AI_SERVICE_KEY: "" })).toThrow(
      /AI_SERVICE_KEY/,
    );
    expect(() =>
      assertSafeRuntimeConfig({ NODE_ENV: "production", AI_SERVICE_KEY: "pendek" }),
    ).toThrow(/AI_SERVICE_KEY/);
    expect(() =>
      assertSafeRuntimeConfig({ NODE_ENV: "production", AI_SERVICE_KEY: "k".repeat(32) }),
    ).not.toThrow();
    expect(() => assertSafeRuntimeConfig({ NODE_ENV: "development" })).not.toThrow();
  });
});
