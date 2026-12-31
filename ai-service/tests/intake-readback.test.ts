import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { runAgent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { trace } from "../src/agent/trace";
import { env } from "../src/config/env";
import { FakeLlmClient } from "../src/llm/client";
import { AppError } from "../src/shared/errors";

let server: ReturnType<typeof Bun.serve>;
let batchPosts = 0;
const originalBackendUrl = env.BACKEND_URL;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/api/batches" && request.method === "POST") {
        batchPosts += 1;
        const body = (await request.json()) as {
          batches: Array<{ species: string; kg: number; grade: string; ice: string }>;
        };
        return new Response(
          JSON.stringify({
            success: true,
            message: "Batch berhasil dikonfirmasi.",
            data: {
              batches: body.batches.map((batch, index) => ({
                id: `batch-${index + 1}`,
                species: batch.species,
                kg: batch.kg,
                grade: batch.grade,
                ice: batch.ice,
                status: "confirmed",
                ask_price_per_kg: null,
              })),
            },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          success: false,
          message: `Endpoint ${url.pathname} tidak ada.`,
          code: "NOT_FOUND",
        }),
        { status: 404, headers: { "content-type": "application/json" } },
      );
    },
  });
  env.BACKEND_URL = `http://localhost:${server.port}`;
});

afterEach(() => {
  batchPosts = 0;
});

afterAll(() => {
  server.stop(true);
  env.BACKEND_URL = originalBackendUrl;
});

const confirmTool = tools.find((tool) => tool.name === "intake.confirm");
if (!confirmTool) throw new Error("tool intake.confirm tidak terdaftar di katalog agent");

const ctx = {
  actorId: "user-1",
  role: "pelelang" as const,
  runId: "run-1",
  sessionCookie: "better-auth.session_token=rahasia",
};

const batch = { species: "tongkol", kg: 120, grade: "A" as const, ice: "aman" as const };

describe("baca ulang intake sebagai error domain", () => {
  test("intake.confirm tanpa readback_confirmed ditolak sebagai AppError, bukan Error biasa", async () => {
    let failure: unknown;
    try {
      await confirmTool.handler({ batches: [batch], readback_confirmed: false }, ctx);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(AppError);
    expect((failure as AppError).code).toBe("READBACK_NOT_CONFIRMED");
    expect(batchPosts).toBe(0);
  });

  test("penolakan baca ulang jadi umpan balik model: run lanjut dan batch hanya tersimpan sekali", async () => {
    const llm = new FakeLlmClient((_messages, step) => {
      if (step === 0) {
        return {
          text: "",
          toolCalls: [
            {
              id: "1",
              name: "intake.confirm",
              arguments: { batches: [batch], readback_confirmed: false },
            },
          ],
        };
      }
      if (step === 1) {
        return {
          text: "",
          toolCalls: [
            {
              id: "2",
              name: "intake.confirm",
              arguments: { batches: [batch], readback_confirmed: true },
            },
          ],
        };
      }
      return { text: "Batch tersimpan setelah baca ulang disetujui.", toolCalls: [] };
    });

    const runId = crypto.randomUUID();
    const result = await runAgent(
      "simpan batch",
      tools,
      llm,
      { ...ctx, runId },
      {
        tasks: [{ label: "Simpan batch", tool: "intake.confirm" }],
      },
    );

    // Run tidak gugur: tugas tuntas dan loop berhenti deterministik setelah tugas selesai.
    expect(result.tasks[0]?.status).toBe("done");
    expect(result.text).toContain("Semua tugas selesai");
    // Hanya panggilan yang sudah disetujui pelelang yang menyentuh backend.
    expect(batchPosts).toBe(1);

    const refusal = (trace.getRun(runId)?.trace ?? []).find(
      (item) => item.tool === "intake.confirm" && item.kind === "guardrail",
    );
    expect(refusal?.errorCode).toBe("READBACK_NOT_CONFIRMED");
    expect(refusal?.output).toContain("Baca ulang belum disetujui");
  });
});
