import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { runAgent } from "../src/agent/loop";
import { assertAllowed } from "../src/agent/policy";
import { defineTool, type AnyTool } from "../src/agent/registry";
import { trace } from "../src/agent/trace";
import { env } from "../src/config/env";
import { FakeLlmClient, hasLlmKey, OpenAiCompatibleClient } from "../src/llm/client";
import { llmConfig } from "../src/llm/config";
import { ConflictError, ForbiddenError } from "../src/shared/errors";

const ctx = (over: Partial<{ role: "pelelang" | "mitra" | "agent"; cookie: string }> = {}) => ({
  actorId: "user-1",
  role: over.role ?? ("pelelang" as const),
  runId: crypto.randomUUID(),
  ...(over.cookie ? { sessionCookie: over.cookie } : {}),
});

const objectParams = { type: "object", properties: {}, additionalProperties: false };

describe("disiplin rencana dan idempotensi loop agent", () => {
  test("write tool di luar rencana tugas ditolak, read tool tetap bebas", async () => {
    let writeCalls = 0;
    let readCalls = 0;
    const read = defineTool({
      name: "test.read",
      description: "baca",
      input: z.object({}),
      parameters: objectParams,
      permission: "public",
      sideEffect: "read",
      handler: async () => {
        readCalls++;
        return "data";
      },
    });
    const write = defineTool({
      name: "test.write",
      description: "tulis",
      input: z.object({}),
      parameters: objectParams,
      permission: "public",
      sideEffect: "write",
      handler: async () => {
        writeCalls++;
        return "ditulis";
      },
    });
    const runId = crypto.randomUUID();
    const llm = new FakeLlmClient((_messages, step) => {
      if (step === 0)
        return { text: "", toolCalls: [{ id: "1", name: "test.write", arguments: {} }] };
      if (step === 1)
        return { text: "", toolCalls: [{ id: "2", name: "test.read", arguments: {} }] };
      return { text: "selesai", toolCalls: [] };
    });
    const result = await runAgent(
      "baca dulu",
      [read, write] as AnyTool[],
      llm,
      { ...ctx(), runId },
      { tasks: [{ label: "Baca data", tool: "test.read" }] },
    );
    expect(writeCalls).toBe(0);
    expect(readCalls).toBe(1);
    expect(result.tasks[0]?.status).toBe("done");
    const run = trace.getRun(runId);
    expect(
      (run?.trace ?? []).some(
        (item) => item.tool === "test.write" && item.output.includes("di luar rencana"),
      ),
    ).toBe(true);
  });

  test("read tool di luar rencana tetap boleh dipanggil sebelum tugas tulis", async () => {
    let readCalls = 0;
    let writeCalls = 0;
    const read = defineTool({
      name: "test.read",
      description: "baca",
      input: z.object({}),
      parameters: objectParams,
      permission: "public",
      sideEffect: "read",
      handler: async () => {
        readCalls++;
        return "data";
      },
    });
    const write = defineTool({
      name: "test.write",
      description: "tulis",
      input: z.object({}),
      parameters: objectParams,
      permission: "public",
      sideEffect: "write",
      handler: async () => {
        writeCalls++;
        return "ditulis";
      },
    });
    const llm = new FakeLlmClient((_messages, step) => {
      if (step === 0)
        return { text: "", toolCalls: [{ id: "1", name: "test.read", arguments: {} }] };
      return { text: "", toolCalls: [{ id: "2", name: "test.write", arguments: {} }] };
    });
    const result = await runAgent("tulis", [read, write] as AnyTool[], llm, ctx(), {
      tasks: [{ label: "Tulis data", tool: "test.write" }],
    });
    expect(readCalls).toBe(1);
    expect(writeCalls).toBe(1);
    expect(result.tasks[0]?.status).toBe("done");
  });

  test("panggilan idempoten dengan kunci sama memakai hasil sebelumnya, handler sekali jalan", async () => {
    let calls = 0;
    const confirm = defineTool({
      name: "test.confirm",
      description: "konfirmasi",
      input: z.object({ batchId: z.string() }),
      parameters: objectParams,
      permission: "public",
      sideEffect: "write",
      idempotencyKey: (input) => `confirm:${input.batchId}`,
      handler: async (input) => {
        calls++;
        return `batch ${input.batchId} tersimpan`;
      },
    });
    const runId = crypto.randomUUID();
    const llm = new FakeLlmClient((_messages, step) => {
      if (step <= 1) {
        return {
          text: "",
          toolCalls: [
            { id: String(step + 1), name: "test.confirm", arguments: { batchId: "batch-1" } },
          ],
        };
      }
      return { text: "selesai", toolCalls: [] };
    });
    const result = await runAgent("konfirmasi dua kali", [confirm], llm, { ...ctx(), runId });
    expect(calls).toBe(1);
    expect(result.text).toBe("selesai");
    const run = trace.getRun(runId);
    const confirmSteps = (run?.trace ?? []).filter((item) => item.tool === "test.confirm");
    expect(confirmSteps).toHaveLength(2);
    expect(confirmSteps[1]?.output).toContain("idempoten");
  });
});

describe("timeout LLM", () => {
  let slowServer: ReturnType<typeof Bun.serve>;
  const original = {
    baseUrl: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    timeout: process.env.LLM_TIMEOUT_MS,
  };

  beforeAll(() => {
    slowServer = Bun.serve({
      port: 0,
      async fetch() {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        return Response.json({ choices: [{ message: { content: "terlambat" } }] });
      },
    });
  });

  afterAll(() => {
    slowServer.stop(true);
    for (const [key, value] of [
      ["LLM_BASE_URL", original.baseUrl],
      ["LLM_API_KEY", original.apiKey],
      ["LLM_TIMEOUT_MS", original.timeout],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("provider yang menggantung diputus oleh timeout, tidak menunggu selamanya", async () => {
    process.env.LLM_BASE_URL = `http://localhost:${slowServer.port}`;
    process.env.LLM_API_KEY = "test";
    process.env.LLM_TIMEOUT_MS = "150";
    const started = Date.now();
    await expect(
      new OpenAiCompatibleClient().chat([{ role: "user", content: "halo" }], []),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("preset provider LLM bisa digonta-ganti", () => {
  const keys = [
    "LLM_PROVIDER",
    "LLM_BASE_URL",
    "LLM_API_KEY",
    "OPENCODE_GO_API_KEY",
    "NARAROUTER_API_KEY",
    "LLM_MODEL",
    "LLM_FALLBACK_MODELS",
  ];
  const saved = new Map<string, string | undefined>();

  function setEnv(values: Record<string, string | undefined>): void {
    for (const key of keys) {
      if (!saved.has(key)) saved.set(key, process.env[key]);
      const value = values[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  afterEach(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    saved.clear();
  });

  test("opencode-go: baseUrl & model default hy4-flash, key dari OPENCODE_GO_API_KEY", () => {
    setEnv({ LLM_PROVIDER: "opencode-go", OPENCODE_GO_API_KEY: "k-test" });
    const cfg = llmConfig();
    expect(cfg.baseUrl).toBe("https://opencode.ai/inference/go/openai/v1");
    expect(cfg.model).toBe("hy4-flash");
    expect(cfg.models).toContain("glm-5.3-flash");
    expect(cfg.models).toContain("deepseek-v4.1-flash");
    expect(hasLlmKey()).toBe(true);
  });

  test("nararouter: baseUrl router.bynara.id, model free + cadangan, key dari NARAROUTER_API_KEY", () => {
    setEnv({ LLM_PROVIDER: "nararouter", NARAROUTER_API_KEY: "sk-nry-test" });
    const cfg = llmConfig();
    expect(cfg.label).toBe("NaraRouter");
    expect(cfg.baseUrl).toBe("https://router.bynara.id/v1");
    expect(cfg.model).toBe("mistral-medium-free");
    expect(cfg.models).toEqual(["mistral-medium-free", "glm-5.3-flash-free", "subq-savant-1.5"]);
    expect(cfg.apiKey).toBe("sk-nry-test");
    expect(hasLlmKey()).toBe(true);
  });

  test("ganti provider ke groq lewat env tanpa ubah kode", () => {
    setEnv({ LLM_PROVIDER: "groq", LLM_API_KEY: "g-test" });
    const cfg = llmConfig();
    expect(cfg.baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(cfg.model).toBe("openai/gpt-oss-20b");
  });

  test("model utama gagal → otomatis pindah ke model cadangan", async () => {
    const seen: string[] = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const body = (await request.json()) as { model: string };
        seen.push(body.model);
        if (body.model === "primary-model") {
          return new Response("upstream error", { status: 500 });
        }
        return Response.json({
          choices: [{ message: { content: "dari model cadangan" } }],
        });
      },
    });
    try {
      setEnv({
        LLM_PROVIDER: "custom",
        LLM_BASE_URL: `http://localhost:${server.port}`,
        LLM_API_KEY: "k-test",
        LLM_MODEL: "primary-model",
        LLM_FALLBACK_MODELS: "secondary-model,free-model",
      });
      const reply = await new OpenAiCompatibleClient().chat(
        [{ role: "user", content: "halo" }],
        [],
      );
      expect(reply.text).toBe("dari model cadangan");
      expect(seen).toEqual(["primary-model", "secondary-model"]);
    } finally {
      server.stop(true);
    }
  });
});

describe("nama tool di wire", () => {
  test("tool bertitik dikirim sebagai underscore dan dipetakan balik saat respons", async () => {
    const seenNames: string[] = [];
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const body = (await request.json()) as {
          tools?: Array<{ function: { name: string } }>;
        };
        seenNames.push(...(body.tools ?? []).map((tool) => tool.function.name));
        return Response.json({
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-1",
                    type: "function",
                    function: { name: "intake_parse", arguments: "{}" },
                  },
                ],
              },
            },
          ],
        });
      },
    });
    try {
      const original = {
        provider: process.env.LLM_PROVIDER,
        baseUrl: process.env.LLM_BASE_URL,
        apiKey: process.env.LLM_API_KEY,
        model: process.env.LLM_MODEL,
        fallback: process.env.LLM_FALLBACK_MODELS,
      };
      process.env.LLM_PROVIDER = "custom";
      process.env.LLM_BASE_URL = `http://localhost:${server.port}`;
      process.env.LLM_API_KEY = "k-test";
      process.env.LLM_MODEL = "model-uji";
      process.env.LLM_FALLBACK_MODELS = "";
      try {
        const reply = await new OpenAiCompatibleClient().chat(
          [{ role: "user", content: "parse" }],
          [
            {
              name: "intake.parse",
              description: "parse",
              parameters: { type: "object", properties: {} },
            },
            {
              name: "supply.list",
              description: "supply",
              parameters: { type: "object", properties: {} },
            },
          ],
        );
        expect(seenNames).toEqual(["intake_parse", "supply_list"]);
        expect(seenNames.every((name) => /^[a-zA-Z0-9_-]{1,64}$/.test(name))).toBe(true);
        expect(reply.toolCalls[0]?.name).toBe("intake.parse");
      } finally {
        for (const [key, value] of [
          ["LLM_PROVIDER", original.provider],
          ["LLM_BASE_URL", original.baseUrl],
          ["LLM_API_KEY", original.apiKey],
          ["LLM_MODEL", original.model],
          ["LLM_FALLBACK_MODELS", original.fallback],
        ] as const) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    } finally {
      server.stop(true);
    }
  });
});

describe("argumen tool rusak dari provider", () => {
  test("JSON argumen terpotong tidak menjatuhkan chat; error dibawa ke loop", async () => {
    const server = Bun.serve({
      port: 0,
      async fetch() {
        return Response.json({
          choices: [
            {
              message: {
                content: "",
                tool_calls: [
                  {
                    id: "call-1",
                    type: "function",
                    function: { name: "supply_list", arguments: '{"batchId": "abc' },
                  },
                ],
              },
            },
          ],
        });
      },
    });
    const original = {
      provider: process.env.LLM_PROVIDER,
      baseUrl: process.env.LLM_BASE_URL,
      apiKey: process.env.LLM_API_KEY,
      model: process.env.LLM_MODEL,
      fallback: process.env.LLM_FALLBACK_MODELS,
    };
    try {
      process.env.LLM_PROVIDER = "custom";
      process.env.LLM_BASE_URL = `http://localhost:${server.port}`;
      process.env.LLM_API_KEY = "k-test";
      process.env.LLM_MODEL = "model-uji";
      process.env.LLM_FALLBACK_MODELS = "";
      const reply = await new OpenAiCompatibleClient().chat(
        [{ role: "user", content: "halo" }],
        [{ name: "supply.list", description: "supply", parameters: { type: "object" } }],
      );
      const call = reply.toolCalls[0];
      expect(call?.name).toBe("supply.list");
      expect(call?.arguments).toEqual({});
      expect(call?.argumentsError).toContain("bukan JSON valid");
    } finally {
      for (const [key, value] of [
        ["LLM_PROVIDER", original.provider],
        ["LLM_BASE_URL", original.baseUrl],
        ["LLM_API_KEY", original.apiKey],
        ["LLM_MODEL", original.model],
        ["LLM_FALLBACK_MODELS", original.fallback],
      ] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      server.stop(true);
    }
  });
});

describe("pre-check approval gate di policy", () => {
  let backend: ReturnType<typeof Bun.serve>;
  const originalBackendUrl = env.BACKEND_URL;
  const calls: string[] = [];

  beforeAll(() => {
    backend = Bun.serve({
      port: 0,
      fetch(request) {
        const url = new URL(request.url);
        calls.push(url.pathname);
        if (url.pathname === "/api/allocations/draft-1") {
          return Response.json({
            success: true,
            message: "ok",
            data: { id: "draft-1", status: "draft" },
          });
        }
        if (url.pathname === "/api/allocations/approved-1") {
          return Response.json({
            success: true,
            message: "ok",
            data: { id: "approved-1", status: "approved" },
          });
        }
        return Response.json(
          { success: false, message: "Alokasi tidak ditemukan.", code: "ALLOCATION_NOT_FOUND" },
          { status: 404 },
        );
      },
    });
    env.BACKEND_URL = `http://localhost:${backend.port}`;
  });

  afterEach(() => {
    calls.length = 0;
  });

  afterAll(() => {
    backend.stop(true);
    env.BACKEND_URL = originalBackendUrl;
  });

  const approvedTool = defineTool({
    name: "test.approved",
    description: "butuh approval",
    input: z.object({ allocationId: z.string() }),
    parameters: objectParams,
    permission: "pelelang_approved",
    sideEffect: "external",
    handler: async () => "ok",
  }) as AnyTool;

  test("alokasi draft ditolak lebih awal dengan APPROVAL_GATE_LOCKED", async () => {
    await expect(assertAllowed(approvedTool, { allocationId: "draft-1" }, ctx())).rejects.toThrow(
      ConflictError,
    );
    expect(calls).toEqual(["/api/allocations/draft-1"]);
  });

  test("alokasi approved lolos pre-check", async () => {
    await expect(
      assertAllowed(approvedTool, { allocationId: "approved-1" }, ctx()),
    ).resolves.toBeUndefined();
  });

  test("mitra ditolak sebelum menyentuh backend", async () => {
    await expect(
      assertAllowed(approvedTool, { allocationId: "approved-1" }, ctx({ role: "mitra" })),
    ).rejects.toThrow(ForbiddenError);
    expect(calls).toHaveLength(0);
  });
});
