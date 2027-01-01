import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { callBackend } from "../src/agent/backend-client";
import { runAgent } from "../src/agent/loop";
import { assertAllowed } from "../src/agent/policy";
import {
  defineTool,
  selectToolsForRun,
  type Permission,
  type RegisteredTool,
} from "../src/agent/registry";
import { TOOL_SPECS } from "../src/agent/tool-specs";
import { tools } from "../src/agent/tools";
import { env } from "../src/config/env";
import { FakeLlmClient } from "../src/llm/client";
import { AppError } from "../src/shared/errors";

const objParams = { type: "object", properties: {}, additionalProperties: false };
const ctx = (role: "pelelang" | "mitra" | "agent") => ({
  actorId: "user-1",
  role,
  runId: crypto.randomUUID(),
});

describe("registry tool per peran dan konteks", () => {
  test("pelelang tidak menerima tool khusus mitra, mitra tidak menerima tool pelelang", () => {
    const pelelang = selectToolsForRun(tools, { role: "pelelang" }).map((t) => t.name);
    expect(pelelang).toHaveLength(20);
    expect(pelelang).not.toContain("request.quote");
    expect(pelelang).not.toContain("request.waitlist");
    expect(pelelang).toContain("supply.list");
    expect(pelelang).toContain("action.request");

    const mitra = selectToolsForRun(tools, { role: "mitra" }).map((t) => t.name);
    expect(mitra.sort()).toEqual(
      [
        "deal.adjust",
        "deals.list",
        "deals.receivables",
        "decisions.list",
        "demand.list",
        "demand.upsert",
        "offers.list",
        "offers.respond",
        "request.quote",
        "request.waitlist",
      ].sort(),
    );

    expect(selectToolsForRun(tools, { role: "agent" })).toEqual([]);
  });

  test("konteks tugas: write di luar rencana tidak dikirim, read tetap dikirim", () => {
    const visible = selectToolsForRun(tools, {
      role: "pelelang",
      taskTools: ["offers.send"],
    }).map((t) => t.name);
    expect(visible).toContain("offers.send");
    expect(visible).toContain("supply.list");
    expect(visible).toContain("offers.list");
    expect(visible).not.toContain("intake.confirm");
    expect(visible).not.toContain("allocation.plan");
    expect(visible).not.toContain("mitra.invite");
  });

  test("tool keputusan manusia tidak pernah terpilih untuk peran apa pun", () => {
    const human = defineTool({
      name: "test.approve",
      description: "approval",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "pelelang",
      authority: "human",
      sideEffect: "write",
      handler: async () => "ok",
    });
    for (const role of ["pelelang", "mitra", "agent"] as const) {
      expect(selectToolsForRun([human], { role })).toEqual([]);
    }
  });

  test("loop hanya mengirim tool peran pemanggil ke model", async () => {
    let sentTools: string[] = [];
    let systemPrompt = "";
    const llm = new FakeLlmClient((messages, step, sent) => {
      if (step === 0) {
        sentTools = sent.map((tool) => tool.name);
        systemPrompt = messages.find((m) => m.role === "system")?.content ?? "";
        // Model tetap mencoba tool pelelang yang tidak dikirimkan.
        return {
          text: "",
          toolCalls: [{ id: "1", name: "supply.list", arguments: {} }],
        };
      }
      return { text: "selesai", toolCalls: [] };
    });
    const result = await runAgent("lihat stok", tools, llm, ctx("mitra"));
    expect(result.text).toBe("selesai");
    expect(sentTools).not.toContain("supply.list");
    expect(sentTools).toContain("request.quote");
    expect(systemPrompt).not.toContain("intake.confirm");
    expect(systemPrompt).toContain("request.quote");
  });

  test("tugas dengan tool peran lain ditolak di muka, model tidak dipanggil", async () => {
    let llmCalls = 0;
    const llm = new FakeLlmClient(() => {
      llmCalls += 1;
      return { text: "selesai", toolCalls: [] };
    });
    await expect(
      runAgent("lihat stok", tools, llm, ctx("mitra"), {
        tasks: [{ label: "Lihat stok", tool: "supply.list" }],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(llmCalls).toBe(0);
  });
});

describe("policy fail-closed", () => {
  test("assertAllowed menolak tool manusia untuk semua peran", async () => {
    const human = defineTool({
      name: "test.approve",
      description: "approval",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "public",
      authority: "human",
      sideEffect: "write",
      handler: async () => "ok",
    });
    await expect(assertAllowed(human, {}, ctx("pelelang"))).rejects.toMatchObject({
      code: "HUMAN_ONLY_TOOL",
    });
  });

  test("permission tidak dikenal ditolak, bukan lolos atau crash", async () => {
    const tool: RegisteredTool = {
      ...defineTool({
        name: "test.aneh",
        description: "aneh",
        input: z.object({}).strict(),
        parameters: objParams,
        permission: "public",
        sideEffect: "read",
        handler: async () => "ok",
      }),
      permission: "tidak-dikenal" as Permission,
    };
    await expect(assertAllowed(tool, {}, ctx("pelelang"))).rejects.toBeInstanceOf(AppError);
  });

  test("allocationId bukan string ditolak approval gate tanpa menyentuh backend", async () => {
    const approved = defineTool({
      name: "test.approved",
      description: "butuh approval",
      input: z.object({}).strict(),
      parameters: objParams,
      permission: "pelelang_approved",
      sideEffect: "external",
      handler: async () => "ok",
    });
    await expect(
      assertAllowed(approved, { allocationId: 123 }, ctx("pelelang")),
    ).rejects.toMatchObject({ code: "APPROVAL_GATE_LOCKED" });
    await expect(
      assertAllowed(approved, { allocationId: "" }, ctx("pelelang")),
    ).rejects.toMatchObject({ code: "APPROVAL_GATE_LOCKED" });
  });
});

describe("katalog tool satu sumber kebenaran", () => {
  test("28 entri unik: 22 agent dari definisi tool, 6 human-only", () => {
    expect(TOOL_SPECS).toHaveLength(28);
    expect(new Set(TOOL_SPECS.map((spec) => spec.name)).size).toBe(28);
    const human = TOOL_SPECS.filter((spec) => spec.authority === "human").map((s) => s.name);
    expect(human.sort()).toEqual(
      [
        "allocation.approve",
        "batch.downgrade",
        "deals.cancel",
        "deals.pay",
        "deals.settle",
        "report.closeDay",
      ].sort(),
    );
    for (const tool of tools) {
      const spec = TOOL_SPECS.find((entry) => entry.name === tool.name);
      expect(spec?.authority).toBe("agent");
      expect(spec?.permission).toBe(tool.permission);
      expect(spec?.side_effect).toBe(tool.sideEffect);
      expect(spec?.description).toBe(tool.summary);
      expect(spec?.backend_endpoint).toBe(tool.backendEndpoint ?? null);
    }
  });
});

describe("backend client tervalidasi dan berbatas waktu", () => {
  let server: ReturnType<typeof Bun.serve>;
  const originalBackendUrl = env.BACKEND_URL;
  const okSchema = z.object({ items: z.array(z.string()) }).passthrough();

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === "/api/ok") {
          return Response.json({ success: true, message: "ok", data: { items: ["a"] } });
        }
        if (url.pathname === "/api/bad-shape") {
          return Response.json({ success: true, message: "ok", data: { items: "bukan-array" } });
        }
        if (url.pathname === "/api/false-success") {
          return Response.json({ success: false, message: "gagal diam-diam", code: "ANEH" });
        }
        if (url.pathname === "/api/no-data") {
          return Response.json({ success: true, message: "ok" });
        }
        if (url.pathname === "/api/slow") {
          await new Promise((resolve) => setTimeout(resolve, 400));
          return Response.json({ success: true, message: "ok", data: { items: [] } });
        }
        return Response.json(
          { success: false, message: "tidak ada", code: "NOT_FOUND" },
          { status: 404 },
        );
      },
    });
    env.BACKEND_URL = `http://localhost:${server.port}`;
  });

  afterAll(() => {
    server.stop(true);
    env.BACKEND_URL = originalBackendUrl;
  });

  test("respons sah lolos skema", async () => {
    await expect(callBackend("/api/ok", { schema: okSchema })).resolves.toEqual({
      items: ["a"],
    });
  });

  test("data berubah bentuk gagal tertutup", async () => {
    await expect(callBackend("/api/bad-shape", { schema: okSchema })).rejects.toMatchObject({
      code: "BACKEND_RESPONSE_INVALID",
    });
    await expect(callBackend("/api/no-data", { schema: okSchema })).rejects.toMatchObject({
      code: "BACKEND_RESPONSE_INVALID",
    });
  });

  test("envelope gagal pada HTTP 200 bukan diteruskan sebagai sukses", async () => {
    const error = await callBackend("/api/false-success", { schema: okSchema }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).httpStatus).toBe(502);
    expect((error as AppError).code).toBe("ANEH");
  });

  test("path di luar /api/ ditolak sebelum fetch", async () => {
    await expect(
      callBackend("https://contoh.invalid/api/ok", { schema: okSchema }),
    ).rejects.toMatchObject({ code: "BACKEND_PATH_INVALID" });
  });

  test("backend menggantung diputus timeout", async () => {
    const started = Date.now();
    await expect(
      callBackend("/api/slow", { schema: okSchema, timeoutMs: 50 }),
    ).rejects.toMatchObject({ code: "BACKEND_UNAVAILABLE" });
    expect(Date.now() - started).toBeLessThan(350);
  });
});
