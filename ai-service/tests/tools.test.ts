import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { runAgent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { FakeLlmClient } from "../src/llm/client";

interface CapturedCall {
  method: string;
  path: string;
  cookie: string | null;
  body: unknown;
}

const calls: CapturedCall[] = [];
let server: ReturnType<typeof Bun.serve>;
const originalBackendUrl = env.BACKEND_URL;
const originalAiKey = env.AI_SERVICE_KEY;

function envelope(message: string, data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, message, data }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function failure(message: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ success: false, message, code }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const body =
        request.method === "GET" ? undefined : await request.json().catch(() => undefined);
      calls.push({
        method: request.method,
        path: `${url.pathname}${url.search}`,
        cookie: request.headers.get("cookie"),
        body,
      });
      if (url.pathname === "/api/supply") {
        return envelope("Daftar supply hari ini berhasil dimuat.", {
          items: [
            {
              batch: {
                id: "batch-1",
                species: "tongkol",
                kg: 120,
                grade: "A",
                ice: "aman",
                ask_price_per_kg: 30000,
              },
              allocated_kg: 0,
              remaining_kg: 120,
              freshness_minutes_left: 240,
              urgency: "aman",
            },
          ],
        });
      }
      if (url.pathname === "/api/allocations/plan") {
        return envelope(
          "Rencana alokasi draft berhasil disusun.",
          {
            allocation: {
              id: "alloc-1",
              status: "draft",
              items: [
                {
                  batch_id: "batch-1",
                  partner_id: "partner-pasar-segar",
                  partner_name: "Pasar Segar",
                  kg: 120,
                  price_per_kg: 29000,
                  yesterday_price: 28000,
                  tengkulak_price: 25500,
                  reason: "Grade A cocok untuk pasar Pasar Segar.",
                },
              ],
            },
          },
          201,
        );
      }
      if (url.pathname === "/api/offers/offer-1/respond") {
        const payload = body as { action?: string } | undefined;
        if (payload?.action === "accept") {
          return failure(
            "Offer sedang nego di luar batas izin, butuh approval eksplisit pelelang sebelum diterima.",
            "ESCALATED_NEGOTIATION_LOCKED",
            409,
          );
        }
        return envelope("Usulan negosiasi dinaikkan ke persetujuan pelelang.", {
          offer: { id: "offer-1", status: "negotiating" },
          deal: null,
          next: "Usulan harga dicatat, menunggu keputusan pelelang.",
          redistributed: null,
        });
      }
      if (url.pathname === "/api/deals/deal-1/cancel") {
        return envelope("Transaksi dibatalkan; stok dan piutang sudah dikoreksi.", {
          deal: {
            id: "deal-1",
            offer_id: "offer-1",
            batch_id: "batch-1",
            partner_id: "partner-pasar-segar",
            kg: 80,
            actual_kg: null,
            price_per_kg: 29000,
            receivable: 0,
            paid_amount: 0,
            status: "cancelled",
            outstanding: 0,
          },
        });
      }
      if (url.pathname === "/api/batches/batch-1/downgrade") {
        return envelope("Grade batch diturunkan; penawaran aktif dialihkan ke pengolah.", {
          batch: { id: "batch-1", species: "tongkol", grade: "B", kg: 120 },
          expired_offers: ["offer-1"],
          redistributed: [
            {
              id: "offer-9",
              allocation_id: "alloc-1",
              batch_id: "batch-1",
              partner_id: "partner-pengolah-pindang",
              partner_name: "Pengolah Pindang",
              kg: 120,
              price_per_kg: 12000,
              status: "sent",
              deadline_at: "2026-12-30T08:06:00.000Z",
            },
          ],
        });
      }
      return failure(`Endpoint ${url.pathname} tidak ada di mock.`, "NOT_FOUND", 404);
    },
  });
  env.BACKEND_URL = `http://localhost:${server.port}`;
});

afterEach(() => {
  calls.length = 0;
  env.AI_SERVICE_KEY = originalAiKey;
});

afterAll(() => {
  server.stop(true);
  env.BACKEND_URL = originalBackendUrl;
});

describe("tool agent lewat backend HTTP", () => {
  test("supply.list dan allocation.plan memanggil endpoint backend dan meneruskan cookie", async () => {
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? { text: "", toolCalls: [{ id: "1", name: "supply.list", arguments: {} }] }
        : {
            text: "",
            toolCalls: [{ id: "2", name: "allocation.plan", arguments: { batchIds: ["batch-1"] } }],
          },
    );
    const result = await runAgent(
      "susun rencana",
      tools,
      llm,
      {
        actorId: "user-1",
        role: "pelelang",
        runId: crypto.randomUUID(),
        sessionCookie: "better-auth.session_token=rahasia",
      },
      {
        tasks: [
          { label: "Lihat supply", tool: "supply.list" },
          { label: "Susun rencana", tool: "allocation.plan" },
        ],
      },
    );

    expect(result.tasks.every((task) => task.status === "done")).toBe(true);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /api/supply",
      "POST /api/allocations/plan",
    ]);
    expect(calls[0]?.cookie).toBe("better-auth.session_token=rahasia");
    expect(calls[1]?.body).toEqual({ batch_ids: ["batch-1"] });
    const supplyTrace = result.text.length > 0;
    expect(supplyTrace).toBe(true);
  });

  test("penolakan guardrail backend (409) jadi umpan balik model dan run tetap selesai", async () => {
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            toolCalls: [
              {
                id: "1",
                name: "offers.respond",
                arguments: { offerId: "offer-1", action: "accept" },
              },
            ],
          }
        : {
            text: "",
            toolCalls: [
              {
                id: "2",
                name: "offers.respond",
                arguments: { offerId: "offer-1", action: "negotiate", pricePerKg: 20000 },
              },
            ],
          },
    );
    const result = await runAgent(
      "catat nego",
      tools,
      llm,
      { actorId: "user-1", role: "pelelang", runId: crypto.randomUUID() },
      { tasks: [{ label: "Catat nego", tool: "offers.respond" }] },
    );

    expect(calls).toHaveLength(2);
    expect(calls[0]?.body).toMatchObject({ action: "accept" });
    expect(calls[1]?.body).toMatchObject({ action: "negotiate", price_per_kg: 20000 });
    expect(result.tasks[0]?.status).toBe("done");
  });

  test("mitra tidak boleh memakai approvedByPelelang: ditolak sebelum menyentuh backend", async () => {
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            toolCalls: [
              {
                id: "1",
                name: "offers.respond",
                arguments: {
                  offerId: "offer-1",
                  action: "accept",
                  approvedByPelelang: true,
                },
              },
            ],
          }
        : { text: "selesai", toolCalls: [] },
    );
    await runAgent("klaim izin", tools, llm, {
      actorId: "mitra-1",
      role: "mitra",
      runId: crypto.randomUUID(),
    });
    expect(calls).toHaveLength(0);
  });

  test("deals.cancel dan batch.downgrade memanggil endpoint backend yang benar", async () => {
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            toolCalls: [
              {
                id: "1",
                name: "deals.cancel",
                arguments: { dealId: "deal-1", reason: "mitra batal" },
              },
            ],
          }
        : step === 1
          ? {
              text: "",
              toolCalls: [{ id: "2", name: "batch.downgrade", arguments: { batchId: "batch-1" } }],
            }
          : { text: "selesai", toolCalls: [] },
    );
    const result = await runAgent(
      "batalkan deal dan turunkan grade",
      tools,
      llm,
      { actorId: "user-1", role: "pelelang", runId: crypto.randomUUID() },
      {
        tasks: [
          { label: "Batalkan deal", tool: "deals.cancel" },
          { label: "Turunkan grade", tool: "batch.downgrade" },
        ],
      },
    );
    expect(result.tasks.every((task) => task.status === "done")).toBe(true);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/deals/deal-1/cancel",
      "POST /api/batches/batch-1/downgrade",
    ]);
    expect(calls[0]?.body).toEqual({ reason: "mitra batal" });
  });

  test("POST /agent/run mengembalikan run_id, tasks, dan trace snake_case", async () => {
    const app = createApp();
    const runId = crypto.randomUUID();
    const res = await app.handle(
      new Request("http://localhost/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          goal: "cek supply",
          role: "pelelang",
          actor_id: "user-1",
          run_id: runId,
          tasks: [],
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { run_id: string; trace: Array<{ tool: string; step: number }> };
    };
    expect(body.success).toBe(true);
    expect(body.data.run_id).toBe(runId);
    expect(Array.isArray(body.data.trace)).toBe(true);
    expect(body.data.trace.some((item) => item.tool === "agent.final")).toBe(true);
  });
});
