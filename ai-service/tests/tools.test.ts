import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { runAgent } from "../src/agent/loop";
import { assertAllowed } from "../src/agent/policy";
import { TOOL_SPECS } from "../src/agent/tool-specs";
import { tools } from "../src/agent/tools";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { FakeLlmClient } from "../src/llm/client";

interface CapturedCall {
  method: string;
  path: string;
  cookie: string | null;
  actorToken: string | null;
  body: unknown;
}

const calls: CapturedCall[] = [];
/** Alert batch kritis yang dikembalikan mock scan; test nol alert mengosongkannya. */
const defaultCriticalBatchAlerts = [
  {
    id: "alert-1",
    batch_id: "batch-1",
    species: "tongkol",
    grade: "A",
    free_kg: 40,
    remaining_minutes: 35,
    partner_id: "partner-pasar-segar",
    partner_name: "Pasar Segar",
    kg: 40,
    price_per_kg: 26000,
    subtotal: 1040000,
    downgrade: false,
    below_floor: true,
    status: "pending",
    message:
      "Tongkol grade A sisa 40 kg, sisa segar 35 menit. Usul penyelamatan ke Pasar Segar " +
      "40 kg di Rp26.000/kg, total Rp1.040.000. Balas YA untuk lanjut atau TIDAK untuk batal ya, Pak/Bu.",
  },
  {
    id: "alert-2",
    batch_id: "batch-2",
    species: "kembung",
    grade: "B",
    free_kg: 15,
    remaining_minutes: 50,
    partner_id: "partner-pengolah-pindang",
    partner_name: "Pengolah Pindang",
    kg: 15,
    price_per_kg: 12000,
    subtotal: 180000,
    downgrade: true,
    below_floor: false,
    status: "pending",
    message:
      "Kembung grade B sisa 15 kg, sisa segar 50 menit. Usul penyelamatan ke Pengolah Pindang " +
      "15 kg di Rp12.000/kg, total Rp180.000. Balas YA untuk lanjut atau TIDAK untuk batal ya, Pak/Bu.",
  },
];
let criticalBatchAlerts: unknown[] = defaultCriticalBatchAlerts;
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
        actorToken: request.headers.get("x-actor-token"),
        body,
      });
      if (url.pathname === "/api/decisions/pending" && request.method === "GET") {
        const mitra = request.headers.get("x-actor-token")?.includes("mitra") ?? false;
        return envelope("Daftar keputusan berhasil dimuat.", {
          role: mitra ? "mitra" : "pelelang",
          items: [],
          message: mitra
            ? "Usulan nego tongkol grade A 20 kg di Rp26.000/kg masih menunggu keputusan pelelang ya, Pak/Bu."
            : "Ada 1 keputusan yang menunggu Bapak/Ibu pelelang: usulan nego Resto Bahari tongkol grade A 20 kg di Rp26.000/kg. Balas YA untuk menyetujui atau TIDAK untuk menolak ya.",
        });
      }
      if (url.pathname === "/api/deals/receivables" && request.method === "GET") {
        const partnerName = url.searchParams.get("partner_name");
        if (partnerName === "Tanpa Pesan") {
          return envelope("Daftar piutang berhasil dimuat.", {
            total_outstanding: 500000,
            items: [
              {
                id: "deal-9",
                partner_name: "Resto Bahari",
                species: "tongkol",
                grade: "A",
                kg: 40,
                actual_kg: 38,
                price_per_kg: 25000,
                receivable: 950000,
                paid_amount: 450000,
                outstanding: 500000,
                overdue_days: 2,
                created_at: "2026-12-29T02:00:00.000Z",
                status: "overdue",
                floor_price_per_kg: 20000,
              },
            ],
            partners: [
              {
                partner_name: "Resto Bahari",
                total_outstanding: 500000,
                overdue_amount: 500000,
                overdue_days: 2,
                open_deals: 1,
              },
            ],
          });
        }
        if (partnerName) {
          return envelope("Daftar piutang berhasil dimuat.", {
            message: `Piutang ${partnerName} yang belum lunas Rp500.000, menunggak 2 hari ya, Pak/Bu.`,
            total_outstanding: 500000,
            items: [],
            partners: [],
            reliability: {
              partner_name: partnerName,
              cancelled_deals: 1,
              weigh_corrections: 2,
              overdue_deals: 1,
              overdue_amount: 500000,
              message: `${partnerName} pernah batal 1 kali, koreksi timbang 2 kali, dan sedang menunggak Rp500.000.`,
            },
          });
        }
        const mitra = request.headers.get("x-actor-token")?.includes("mitra") ?? false;
        return envelope("Daftar piutang berhasil dimuat.", {
          message: mitra
            ? "Utang Bapak/Ibu yang belum lunas Rp500.000 ya, Pak/Bu."
            : "Yang belum bayar: Resto Bahari Rp500.000, menunggak 2 hari.",
          total_outstanding: 500000,
          items: [],
          partners: [],
        });
      }
      if (url.pathname === "/api/deals/adjustments" && request.method === "POST") {
        const payload = body as { action?: string; species?: string } | undefined;
        if (payload?.action === "cancel" && payload.species === "kembung") {
          return envelope("Penawaran berhasil dibatalkan.", {
            status: "cancelled",
            message: "Baik, penawaran kembungnya sudah saya batalkan ya, Pak/Bu.",
          });
        }
        const messages: Record<string, string> = {
          weigh:
            "Koreksi timbang tongkol jadi 18,5 kg saya ajukan ke pelelang dulu ya, Pak/Bu. Balas YA untuk menjalankan.",
          cancel:
            "Pembatalan deal tongkol saya ajukan ke pelelang dulu ya, Pak/Bu. Balas YA untuk menjalankan.",
          pay: "Pembayaran Rp500.000 saya ajukan untuk dikonfirmasi dulu ya, Pak/Bu. Balas YA untuk mencatat.",
        };
        return envelope("Penyesuaian deal menunggu konfirmasi manusia.", {
          status: "pending",
          message: messages[payload?.action ?? ""] ?? "Menunggu konfirmasi manusia.",
        });
      }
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
      if (url.pathname === "/api/agent/confirmations" && request.method === "POST") {
        const payload = body as { kind?: string; payload?: Record<string, unknown> } | undefined;
        return envelope(
          "Permintaan konfirmasi manusia disiapkan; pengguna cukup membalas YA atau BATAL.",
          {
            id: "pending-1",
            kind: payload?.kind ?? "allocation.approve",
            summary: "Setujui rencana alokasi alloc-1 (120 kg: Pasar Segar 120kg @ Rp29000)",
            status: "pending",
            expires_at: "2026-12-31T11:00:00.000Z",
          },
        );
      }
      if (url.pathname === "/api/offers" && request.method === "GET") {
        return envelope("Daftar penawaran berhasil dimuat.", {
          items: [
            {
              id: "offer-1",
              allocation_id: "alloc-1",
              batch_id: "batch-1",
              partner_id: "partner-resto-bahari",
              partner_name: "Resto Bahari",
              kg: 40,
              price_per_kg: 30000,
              status: "sent",
              deadline_at: "2026-12-31T09:00:00.000Z",
            },
          ],
        });
      }
      if (url.pathname === "/api/partner-requests/quote" && request.method === "POST") {
        const payload = body as Record<string, unknown>;
        const belowFloor =
          typeof payload.proposed_price_per_kg === "number" &&
          payload.proposed_price_per_kg < 28000;
        return envelope("Penawaran permintaan ikan berhasil disiapkan.", {
          request: {
            id: "req-1",
            status: "quoted",
            species: payload.species as string,
            grade: (payload.grade as string | undefined) ?? "A",
            requested_kg: payload.kg as number,
            fulfilled_kg: 15,
            price_per_kg: 28000,
            subtotal: 420000,
            quote_expires_at: "2027-01-01T05:00:00.000Z",
            hold_minutes: 30,
            below_floor: belowFloor,
            alternatives: [
              {
                species: "kembung",
                grade: "B",
                kg: 10,
                price_per_kg: 18000,
                subtotal: 180000,
              },
            ],
            message:
              "Tongkol grade A bisa 15 kg di Rp28.000/kg, total Rp420.000. " +
              "Balas AMBIL untuk menahan 30 menit ya, Pak/Bu.",
          },
        });
      }
      if (url.pathname === "/api/partner-requests/waitlist" && request.method === "POST") {
        const payload = body as Record<string, unknown>;
        if (payload.action === "cancel") {
          return envelope("Antrean mitra berhasil dibatalkan.", {
            waitlist: null,
            message: "Baik, antreannya sudah saya batalkan ya, Pak/Bu.",
          });
        }
        const message =
          "Siap, antrean tongkol 20 kg sudah tercatat. Nanti saya kabari kalau ada lagi ya, Pak/Bu.";
        return envelope("Antrean mitra berhasil dicatat.", {
          waitlist: {
            id: "wait-1",
            status: "waiting",
            species: payload.species as string,
            grade: (payload.grade as string | undefined) ?? null,
            requested_kg: payload.kg as number,
            remaining_kg: payload.kg as number,
            proposed_price_per_kg: (payload.proposed_price_per_kg as number | undefined) ?? null,
            max_price_per_kg: (payload.max_price_per_kg as number | undefined) ?? null,
            expires_at: "2027-01-02T05:00:00.000Z",
            message,
          },
          message,
        });
      }
      if (url.pathname === "/api/demands" && request.method === "POST") {
        const payload = body as Record<string, unknown>;
        return envelope("Kebutuhan mitra berhasil disimpan.", {
          demand: {
            id: "demand-1",
            partner_id: (payload.partner_id as string) ?? "partner-pasar-segar",
            species: (payload.species as string | null) ?? null,
            grade: payload.grade as string,
            kg_per_day: payload.kg_per_day as number,
            max_price_per_kg: payload.max_price_per_kg as number,
            active: (payload.active as boolean) ?? true,
          },
        });
      }
      if (url.pathname === "/api/allocations" && request.method === "GET") {
        return envelope("Daftar rencana alokasi berhasil dimuat.", {
          items: [
            {
              id: "alloc-1",
              status: "draft",
              created_at: "2026-12-30T07:40:00.000Z",
              approved_at: null,
              items: [
                {
                  id: "line-1",
                  allocation_id: "alloc-1",
                  batch_id: "batch-1",
                  partner_id: "partner-pasar-segar",
                  partner_name: "Pasar Segar",
                  kg: 120,
                  price_per_kg: 29000,
                  reason: "Grade A cocok.",
                },
              ],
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
      if (url.pathname === "/api/deals" && request.method === "GET") {
        return envelope("Daftar transaksi berhasil dimuat.", {
          items: [
            {
              id: "deal-1",
              partner_id: "partner-pasar-segar",
              kg: 60,
              actual_kg: 58,
              price_per_kg: 30000,
              receivable: 1740000,
              paid_amount: 1740000,
              outstanding: 0,
              payment_status: "paid",
              overdue_days: 0,
              status: "settled",
            },
            {
              id: "deal-2",
              partner_id: "partner-resto-bahari",
              kg: 40,
              actual_kg: 40,
              price_per_kg: 25000,
              receivable: 1000000,
              paid_amount: 500000,
              outstanding: 500000,
              payment_status: "overdue",
              overdue_days: 2,
              status: "settled",
            },
          ],
        });
      }
      if (url.pathname === "/api/batches" && request.method === "POST") {
        const payload = body as { batches?: Array<{ species: string; kg: number }> } | undefined;
        return envelope(
          "Batch terkonfirmasi berhasil disimpan.",
          {
            batches: (payload?.batches ?? []).map((batch, index) => ({
              id: `batch-baru-${index + 1}`,
              species: batch.species,
              kg: batch.kg,
              grade: "A",
              ice: "aman",
              status: "confirmed",
              ask_price_per_kg: null,
            })),
          },
          201,
        );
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
      if (url.pathname === "/api/partners/invites" && request.method === "POST") {
        return envelope("Mitra ditambahkan dan link undangan dikirim ke WhatsApp mitra.", {
          partner: {
            id: "partner-baru-1",
            name: "Resto Undangan",
            kind: "resto",
            capacity_kg: 60,
            grades: ["A"],
            base_price: 30000,
            yesterday_price: 30000,
            tengkulak_price: 30000,
          },
          invite: {
            id: "invite-1",
            token: "token-undangan-1",
            url: "https://avisa.wedjaw.my.id/invite/token-undangan-1",
            expires_at: "2027-01-08T01:00:00.000Z",
            status: "valid",
          },
        });
      }
      if (url.pathname === "/api/initiative/critical-batch/scan" && request.method === "POST") {
        return envelope("Scan batch kritis selesai.", {
          alerts: criticalBatchAlerts,
          scanned: 3,
          skipped: 1,
        });
      }
      return failure(`Endpoint ${url.pathname} tidak ada di mock.`, "NOT_FOUND", 404);
    },
  });
  env.BACKEND_URL = `http://localhost:${server.port}`;
});

afterEach(() => {
  calls.length = 0;
  criticalBatchAlerts = defaultCriticalBatchAlerts;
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

  test("tool keputusan manusia tidak pernah ikut daftar tool agent", () => {
    const names = tools.map((tool) => tool.name);
    expect(names).not.toContain("allocation.approve");
    expect(names).not.toContain("deals.cancel");
    expect(names).not.toContain("deals.settle");
    expect(names).not.toContain("batch.downgrade");
    expect(names).toContain("allocation.plan");
    expect(names).toContain("allocation.list");
    expect(names).toContain("demand.upsert");
    expect(names).toContain("action.request");
    expect(names).toContain("offers.respond");
    expect(names).toContain("mitra.invite");
    expect(names).toContain("request.quote");
    expect(names).toContain("request.waitlist");
    expect(names).toContain("batch.rescue");
    expect(names).toContain("decisions.list");
    expect(names).toContain("deals.receivables");
    expect(names).toContain("deal.adjust");
    expect(names).toHaveLength(22);
    const catalog = new Map(TOOL_SPECS.map((spec) => [spec.name, spec]));
    expect(catalog.get("deals.pay")?.authority).toBe("human");
    expect(catalog.get("action.request")?.authority).toBe("agent");
    expect(catalog.get("mitra.invite")?.authority).toBe("agent");
    expect(catalog.get("mitra.invite")?.backend_endpoint).toBe("POST /api/partners/invites");
    expect(catalog.get("request.quote")?.authority).toBe("agent");
    expect(catalog.get("request.quote")?.permission).toBe("mitra");
    expect(catalog.get("request.quote")?.backend_endpoint).toBe("POST /api/partner-requests/quote");
    expect(catalog.get("request.waitlist")?.authority).toBe("agent");
    expect(catalog.get("request.waitlist")?.permission).toBe("mitra");
    expect(catalog.get("request.waitlist")?.side_effect).toBe("write");
    expect(catalog.get("request.waitlist")?.backend_endpoint).toBe(
      "POST /api/partner-requests/waitlist",
    );
    expect(catalog.get("batch.rescue")?.authority).toBe("agent");
    expect(catalog.get("batch.rescue")?.permission).toBe("pelelang");
    expect(catalog.get("batch.rescue")?.side_effect).toBe("external");
    expect(catalog.get("batch.rescue")?.backend_endpoint).toBe(
      "POST /api/initiative/critical-batch/scan",
    );
    expect(catalog.get("decisions.list")?.authority).toBe("agent");
    expect(catalog.get("decisions.list")?.permission).toBe("shared");
    expect(catalog.get("decisions.list")?.side_effect).toBe("read");
    expect(catalog.get("decisions.list")?.backend_endpoint).toBe("GET /api/decisions/pending");
    expect(catalog.get("deals.receivables")?.authority).toBe("agent");
    expect(catalog.get("deals.receivables")?.permission).toBe("shared");
    expect(catalog.get("deals.receivables")?.side_effect).toBe("read");
    expect(catalog.get("deals.receivables")?.backend_endpoint).toBe("GET /api/deals/receivables");
    expect(catalog.get("deal.adjust")?.authority).toBe("agent");
    expect(catalog.get("deal.adjust")?.permission).toBe("shared");
    expect(catalog.get("deal.adjust")?.side_effect).toBe("write");
    expect(catalog.get("deal.adjust")?.backend_endpoint).toBe("POST /api/deals/adjustments");
    // Katalog dan tool agent yang terdaftar harus sinkron dua arah.
    for (const tool of tools) {
      const spec = catalog.get(tool.name);
      expect(spec?.authority).toBe("agent");
      expect(spec?.permission).toBe(tool.permission);
      expect(spec?.side_effect).toBe(tool.sideEffect);
    }
    expect(catalog.get("report.closeDay")?.authority).toBe("human");
    expect(catalog.size).toBe(28);
  });

  test("mitra.invite mengirim data mitra ke POST /api/partners/invites dan mengembalikan link undangan", async () => {
    const inviteTool = tools.find((tool) => tool.name === "mitra.invite");
    expect(inviteTool).toBeDefined();
    const output = await inviteTool!.handler(
      {
        name: "Resto Undangan",
        phone: "081234567890",
        kind: "resto",
        capacity_kg: 60,
        grades: "A",
        base_price: 30000,
      },
      {
        actorId: "user-1",
        role: "pelelang",
        runId: crypto.randomUUID(),
      },
    );

    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/partners/invites",
    ]);
    expect(calls[0]?.body).toMatchObject({
      name: "Resto Undangan",
      phone: "081234567890",
      kind: "resto",
      capacity_kg: 60,
      grades: "A",
      base_price: 30000,
    });
    expect(output).toContain("https://avisa.wedjaw.my.id/invite/token-undangan-1");
    expect(output).toContain("Resto Undangan");
  });

  test("allocation.list mengembalikan id, status, dan baris rencana alokasi", async () => {
    const listTool = tools.find((tool) => tool.name === "allocation.list");
    expect(listTool).toBeDefined();
    const output = await listTool!.handler(
      {},
      {
        actorId: "user-1",
        role: "pelelang",
        runId: crypto.randomUUID(),
      },
    );

    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(["GET /api/allocations"]);
    expect(output).toContain("allocationId=alloc-1 status=draft");
    expect(output).toContain("Pasar Segar 120kg Rp29000");
  });

  test("deals.list melaporkan sisa piutang dan status menunggak", async () => {
    const dealsTool = tools.find((tool) => tool.name === "deals.list");
    expect(dealsTool).toBeDefined();
    const toolOutput = await dealsTool!.handler(
      {},
      {
        actorId: "user-1",
        role: "pelelang",
        runId: crypto.randomUUID(),
      },
    );

    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(["GET /api/deals"]);
    expect(toolOutput).toContain("piutang Rp0");
    expect(toolOutput).toMatch(/lunas/);
    expect(toolOutput).toContain("piutang Rp500000");
    expect(toolOutput).toMatch(/menunggak 2 hari/);
  });

  test("intake.confirm meneruskan bound_partner_id dan bound_reason ke backend", async () => {
    const llm = new FakeLlmClient((messages) => {
      const already = messages.some((message) => message.role === "tool");
      return already
        ? { text: "selesai", toolCalls: [] }
        : {
            text: "",
            toolCalls: [
              {
                id: "1",
                name: "intake.confirm",
                arguments: {
                  readback_confirmed: true,
                  batches: [
                    {
                      species: "tongkol",
                      kg: 25,
                      grade: "A",
                      ice: "aman",
                      bound_partner_id: "partner-resto-bahari",
                      bound_reason: "langganan",
                    },
                  ],
                },
              },
            ],
          };
    });
    await runAgent(
      "konfirmasi batch terikat",
      tools,
      llm,
      { actorId: "user-1", role: "pelelang", runId: crypto.randomUUID() },
      { tasks: [{ label: "Simpan batch", tool: "intake.confirm" }] },
    );

    const posted = calls.find((call) => call.path === "/api/batches" && call.method === "POST");
    expect(posted?.body).toEqual({
      batches: [
        {
          species: "tongkol",
          kg: 25,
          grade: "A",
          ice: "aman",
          bound_partner_id: "partner-resto-bahari",
          bound_reason: "langganan",
        },
      ],
    });
  });

  test("tool call meneruskan x-actor-token dari kanal non-cookie (WhatsApp)", async () => {
    const supplyTool = tools.find((tool) => tool.name === "supply.list");
    expect(supplyTool).toBeDefined();
    await supplyTool!.handler(
      {},
      {
        actorId: "wa-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-uji",
      },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(["GET /api/supply"]);
    expect(calls[0]?.actorToken).toBe("token-aktor-uji");
    expect(calls[0]?.cookie).toBeNull();
  });

  test("mitra boleh memakai tool shared (offers.list), tetap ditolak di tool pelelang (supply.list)", async () => {
    const ctx = { actorId: "user-mitra", role: "mitra" as const, runId: crypto.randomUUID() };
    const listOffers = tools.find((tool) => tool.name === "offers.list");
    const supplyList = tools.find((tool) => tool.name === "supply.list");
    expect(listOffers).toBeDefined();
    expect(supplyList).toBeDefined();

    // Guardrail kebijakan peran diperiksa sebelum tool menyentuh backend.
    await expect(assertAllowed(listOffers!, {}, ctx)).resolves.toBeUndefined();
    await expect(assertAllowed(supplyList!, {}, ctx)).rejects.toThrow(/tidak tersedia untuk peran/);
    const inviteTool = tools.find((tool) => tool.name === "mitra.invite");
    expect(inviteTool).toBeDefined();
    await expect(assertAllowed(inviteTool!, {}, ctx)).rejects.toThrow(/tidak tersedia untuk peran/);

    const output = await listOffers!.handler({}, ctx);
    expect(output).toContain("offer-1");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(["GET /api/offers"]);
  });

  test("demand.upsert menyimpan kebutuhan mitra (tanpa partner_id) dan meneruskan payload snake_case", async () => {
    const upsert = tools.find((tool) => tool.name === "demand.upsert");
    expect(upsert).toBeDefined();
    const output = await upsert!.handler(
      { species: "kakap", grade: "A", kg_per_day: 20, max_price_per_kg: 30000 },
      { actorId: "user-mitra", role: "mitra", runId: crypto.randomUUID() },
    );
    expect(output).toContain("Kebutuhan tersimpan");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual(["POST /api/demands"]);
    expect(calls[0]?.body).toEqual({
      species: "kakap",
      grade: "A",
      kg_per_day: 20,
      max_price_per_kg: 30000,
      active: true,
    });
  });

  test("request.quote meneruskan permintaan mitra apa adanya dan mengembalikan message domain", async () => {
    const quote = tools.find((tool) => tool.name === "request.quote");
    expect(quote).toBeDefined();
    expect(quote!.permission).toBe("mitra");
    const output = await quote!.handler(
      { species: "tongkol", kg: 20, grade: "A", proposed_price_per_kg: 25000 },
      {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-mitra",
      },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/partner-requests/quote",
    ]);
    // Harga usulan diteruskan apa adanya, tidak diterima/ditolak agent.
    expect(calls[0]?.body).toEqual({
      species: "tongkol",
      kg: 20,
      grade: "A",
      proposed_price_per_kg: 25000,
    });
    expect(calls[0]?.actorToken).toBe("token-aktor-mitra");
    expect(output).toContain("Stok belum ditahan");
    expect(output).toContain(
      "Tongkol grade A bisa 15 kg di Rp28.000/kg, total Rp420.000. " +
        "Balas AMBIL untuk menahan 30 menit ya, Pak/Bu.",
    );
  });

  test("request.quote tanpa grade dan harga usulan tidak mengirim field opsional", async () => {
    const quote = tools.find((tool) => tool.name === "request.quote");
    expect(quote).toBeDefined();
    const output = await quote!.handler(
      { species: "tongkol", kg: 20 },
      { actorId: "user-mitra", role: "mitra", runId: crypto.randomUUID() },
    );
    expect(calls[0]?.body).toEqual({ species: "tongkol", kg: 20 });
    expect(output).not.toContain("diBawahBatas");
  });

  test("policy request.quote: mitra lolos, pelelang dan agent ditolak sebelum backend", async () => {
    const quote = tools.find((tool) => tool.name === "request.quote");
    expect(quote).toBeDefined();
    const input = { species: "tongkol", kg: 20 };
    await expect(
      assertAllowed(quote!, input, {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
      }),
    ).resolves.toBeUndefined();
    await expect(
      assertAllowed(quote!, input, {
        actorId: "user-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/tidak tersedia untuk peran/);
    await expect(
      assertAllowed(quote!, input, {
        actorId: "agent-1",
        role: "agent",
        runId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/tidak tersedia untuk peran/);
    expect(calls).toHaveLength(0);
  });

  test("request.waitlist join mencatat antrean mitra, proposed dan max tidak tertukar", async () => {
    const waitlist = tools.find((tool) => tool.name === "request.waitlist");
    expect(waitlist).toBeDefined();
    expect(waitlist!.permission).toBe("mitra");
    expect(waitlist!.authority).toBe("agent");
    expect(waitlist!.sideEffect).toBe("write");
    const output = await waitlist!.handler(
      {
        action: "join",
        species: "tongkol",
        kg: 20,
        grade: "A",
        proposed_price_per_kg: 25000,
        max_price_per_kg: 28000,
      },
      {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-mitra",
      },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/partner-requests/waitlist",
    ]);
    // Harga usulan persis dan plafon maksimal diteruskan terpisah, tidak tertukar.
    expect(calls[0]?.body).toEqual({
      action: "join",
      species: "tongkol",
      kg: 20,
      grade: "A",
      proposed_price_per_kg: 25000,
      max_price_per_kg: 28000,
    });
    expect(calls[0]?.actorToken).toBe("token-aktor-mitra");
    expect(output).toContain("bukan deal yang sudah disetujui");
    expect(output).toContain(
      "Siap, antrean tongkol 20 kg sudah tercatat. Nanti saya kabari kalau ada lagi ya, Pak/Bu.",
    );
  });

  test("request.waitlist cancel tanpa field opsional dan waitlist null tetap sampaikan message", async () => {
    const waitlist = tools.find((tool) => tool.name === "request.waitlist");
    expect(waitlist).toBeDefined();
    const output = await waitlist!.handler(
      { action: "cancel" },
      { actorId: "user-mitra", role: "mitra", runId: crypto.randomUUID() },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/partner-requests/waitlist",
    ]);
    expect(calls[0]?.body).toEqual({ action: "cancel" });
    expect(output).not.toContain("wait-1");
    expect(output).toContain("Baik, antreannya sudah saya batalkan ya, Pak/Bu.");
  });

  test("request.waitlist idempotency key stabil untuk input sama, beda untuk aksi/plafon beda", () => {
    const waitlist = tools.find((tool) => tool.name === "request.waitlist");
    expect(waitlist?.idempotencyKey).toBeDefined();
    const input = {
      action: "join",
      species: "Tongkol",
      kg: 20,
      grade: "A",
      proposed_price_per_kg: 25000,
      max_price_per_kg: 28000,
    };
    expect(waitlist!.idempotencyKey!(input)).toBe(
      waitlist!.idempotencyKey!({ ...input, species: "tongkol" }),
    );
    expect(waitlist!.idempotencyKey!(input)).not.toBe(
      waitlist!.idempotencyKey!({ ...input, max_price_per_kg: 29000 }),
    );
    expect(waitlist!.idempotencyKey!(input)).not.toBe(
      waitlist!.idempotencyKey!({ action: "cancel" }),
    );
  });

  test("policy request.waitlist: mitra lolos, pelelang dan agent ditolak sebelum backend", async () => {
    const waitlist = tools.find((tool) => tool.name === "request.waitlist");
    expect(waitlist).toBeDefined();
    const input = { action: "join", species: "tongkol", kg: 20 };
    await expect(
      assertAllowed(waitlist!, input, {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
      }),
    ).resolves.toBeUndefined();
    await expect(
      assertAllowed(waitlist!, input, {
        actorId: "user-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/tidak tersedia untuk peran/);
    await expect(
      assertAllowed(waitlist!, input, {
        actorId: "agent-1",
        role: "agent",
        runId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/tidak tersedia untuk peran/);
    expect(calls).toHaveLength(0);
  });

  test("validasi tool baru fail-closed dan role agent ditolak policy", async () => {
    const quote = tools.find((tool) => tool.name === "request.quote");
    const waitlist = tools.find((tool) => tool.name === "request.waitlist");
    const decisions = tools.find((tool) => tool.name === "decisions.list");
    expect(quote!.input.safeParse({ species: "  ", kg: true }).success).toBe(false);
    expect(waitlist!.input.safeParse({ action: "join" }).success).toBe(false);
    expect(waitlist!.input.safeParse({ action: "cancel", kg: 20 }).success).toBe(false);
    expect(
      waitlist!.input.safeParse({
        action: "join",
        species: "tongkol",
        kg: 20,
        proposed_price_per_kg: 30000,
        max_price_per_kg: 28000,
      }).success,
    ).toBe(false);
    await expect(
      assertAllowed(
        decisions!,
        {},
        {
          actorId: "agent-1",
          role: "agent",
          runId: crypto.randomUUID(),
        },
      ),
    ).rejects.toThrow(/tidak tersedia untuk peran agent/);
  });

  test("batch.rescue memindai batch kritis dan mengembalikan pilihan tanpa batas internal", async () => {
    const rescue = tools.find((tool) => tool.name === "batch.rescue");
    expect(rescue).toBeDefined();
    expect(rescue!.permission).toBe("pelelang");
    expect(rescue!.authority).toBe("agent");
    expect(rescue!.sideEffect).toBe("external");
    const output = await rescue!.handler(
      {},
      {
        actorId: "user-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-pelelang",
      },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/initiative/critical-batch/scan",
    ]);
    expect(calls[0]?.body).toEqual({});
    expect(calls[0]?.actorToken).toBe("token-aktor-pelelang");
    expect(output).toContain("2 alert penyelamatan (3 batch dipindai, 1 dilewati)");
    expect(output).toContain("Stok belum ditahan, belum ada offer atau deal");
    expect(output).toContain("tunggu balasan YA atau TIDAK dari LPI");
    expect(output).toContain(
      "Tongkol grade A sisa 40 kg, sisa segar 35 menit. Usul penyelamatan ke Pasar Segar",
    );
    expect(output.toLowerCase()).not.toContain("floor");
  });

  test("batch.rescue nol alert tetap jelas tanpa pilihan dan tanpa deal", async () => {
    criticalBatchAlerts = [];
    const rescue = tools.find((tool) => tool.name === "batch.rescue");
    expect(rescue).toBeDefined();
    const output = await rescue!.handler(
      {},
      { actorId: "user-pelelang", role: "pelelang", runId: crypto.randomUUID() },
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/initiative/critical-batch/scan",
    ]);
    expect(output).toContain("0 alert penyelamatan (3 batch dipindai, 1 dilewati)");
    expect(output).toContain("Tidak ada pilihan penyelamatan baru");
    expect(output).toContain("Stok belum ditahan, belum ada offer atau deal");
    expect(output).not.toContain("Pilihan utama");
  });

  test("batch.rescue tanpa idempotency basi dan policy menolak mitra sebelum backend", async () => {
    const rescue = tools.find((tool) => tool.name === "batch.rescue");
    expect(rescue?.idempotencyKey).toBeUndefined();
    await expect(
      assertAllowed(
        rescue!,
        {},
        {
          actorId: "user-pelelang",
          role: "pelelang",
          runId: crypto.randomUUID(),
        },
      ),
    ).resolves.toBeUndefined();
    await expect(
      assertAllowed(
        rescue!,
        {},
        {
          actorId: "user-mitra",
          role: "mitra",
          runId: crypto.randomUUID(),
        },
      ),
    ).rejects.toThrow(/tidak tersedia untuk peran/);
    expect(calls).toHaveLength(0);
  });

  test("decisions.list membaca status per peran tanpa memutuskan apa pun", async () => {
    const tool = tools.find((candidate) => candidate.name === "decisions.list");
    expect(tool).toBeDefined();
    expect(tool!.permission).toBe("shared");
    expect(tool!.authority).toBe("agent");
    expect(tool!.sideEffect).toBe("read");

    const pelelang = await tool!.handler(
      {},
      {
        actorId: "user-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-pelelang",
      },
    );
    expect(pelelang).toContain("1 keputusan yang menunggu Bapak/Ibu pelelang");
    expect(pelelang).toContain("Resto Bahari");

    const mitra = await tool!.handler(
      {},
      {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-mitra",
      },
    );
    expect(mitra).toContain("masih menunggu keputusan pelelang");
    expect(mitra).not.toContain("Resto Bahari");
    expect(mitra.toLowerCase()).not.toContain("floor");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /api/decisions/pending",
      "GET /api/decisions/pending",
    ]);
  });

  test("deals.receivables meneruskan partner_name dan message backend apa adanya", async () => {
    const tool = tools.find((candidate) => candidate.name === "deals.receivables");
    expect(tool).toBeDefined();
    expect(tool!.permission).toBe("shared");
    expect(tool!.authority).toBe("agent");
    expect(tool!.sideEffect).toBe("read");

    const pelelang = await tool!.handler(
      { partner_name: "Resto Bahari" },
      {
        actorId: "user-pelelang",
        role: "pelelang",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-pelelang",
      },
    );
    expect(pelelang).toContain(
      "Piutang Resto Bahari yang belum lunas Rp500.000, menunggak 2 hari ya, Pak/Bu.",
    );
    // Keandalan mitra ikut diteruskan apa adanya untuk pertanyaan pelelang.
    expect(pelelang).toContain("pernah batal 1 kali, koreksi timbang 2 kali");
    expect(pelelang.toLowerCase()).not.toContain("floor");

    const mitra = await tool!.handler(
      {},
      {
        actorId: "user-mitra",
        role: "mitra",
        runId: crypto.randomUUID(),
        actorToken: "token-aktor-mitra",
      },
    );
    expect(mitra).toBe("Utang Bapak/Ibu yang belum lunas Rp500.000 ya, Pak/Bu.");
    expect(mitra).not.toContain("Resto Bahari");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /api/deals/receivables?partner_name=Resto%20Bahari",
      "GET /api/deals/receivables",
    ]);
    expect(calls[0]?.actorToken).toBe("token-aktor-pelelang");
  });

  test("deals.receivables tanpa message merangkum items dengan aman", async () => {
    const tool = tools.find((candidate) => candidate.name === "deals.receivables");
    expect(tool).toBeDefined();
    const output = await tool!.handler(
      { partner_name: "Tanpa Pesan" },
      { actorId: "user-pelelang", role: "pelelang", runId: crypto.randomUUID() },
    );
    expect(output).toContain("Total piutang belum lunas Rp500.000.");
    expect(output).toContain("Resto Bahari, tongkol grade A, 40 kg, timbang aktual 38 kg");
    expect(output).toContain("Rp25.000/kg, piutang Rp950.000, sudah dibayar Rp450.000");
    expect(output).toContain("sisa Rp500.000, menunggak 2 hari");
    expect(output).not.toContain("deal-9");
    expect(output).not.toContain("overdue");
    expect(output.toLowerCase()).not.toContain("floor");
  });

  test("deal.adjust weigh, pay, dan cancel pending menegaskan belum dieksekusi", async () => {
    const tool = tools.find((candidate) => candidate.name === "deal.adjust");
    expect(tool).toBeDefined();
    expect(tool!.permission).toBe("shared");
    expect(tool!.authority).toBe("agent");
    expect(tool!.sideEffect).toBe("write");

    // Angka string dari model diterima dan diteruskan sebagai angka.
    const weighInput = tool!.input.parse({
      action: "weigh",
      species: "tongkol",
      actual_kg: "18.5",
    });
    const weigh = await tool!.handler(weighInput, {
      actorId: "user-mitra",
      role: "mitra",
      runId: crypto.randomUUID(),
      actorToken: "token-aktor-mitra",
    });
    expect(weigh).toContain("Koreksi timbang tongkol jadi 18,5 kg saya ajukan");
    expect(weigh).toContain("Belum dieksekusi: masih menunggu balasan YA");

    const payInput = tool!.input.parse({
      action: "pay",
      partner_name: "Resto Bahari",
      amount: "500000",
    });
    const pay = await tool!.handler(payInput, {
      actorId: "user-pelelang",
      role: "pelelang",
      runId: crypto.randomUUID(),
    });
    expect(pay).toContain("Pembayaran Rp500.000 saya ajukan");
    expect(pay).toContain("Belum dieksekusi: masih menunggu balasan YA");

    const cancel = await tool!.handler(
      { action: "cancel", species: "tongkol", reason: "tidak jadi ambil" },
      { actorId: "user-mitra", role: "mitra", runId: crypto.randomUUID() },
    );
    expect(cancel).toContain("Pembatalan deal tongkol saya ajukan");
    expect(cancel).toContain("Belum dieksekusi: masih menunggu balasan YA");

    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/deals/adjustments",
      "POST /api/deals/adjustments",
      "POST /api/deals/adjustments",
    ]);
    expect(calls[0]?.body).toEqual({ action: "weigh", species: "tongkol", actual_kg: 18.5 });
    expect(calls[0]?.actorToken).toBe("token-aktor-mitra");
    expect(calls[1]?.body).toEqual({
      action: "pay",
      amount: 500000,
      partner_name: "Resto Bahari",
    });
    expect(calls[2]?.body).toEqual({
      action: "cancel",
      species: "tongkol",
      reason: "tidak jadi ambil",
    });
  });

  test("deal.adjust cancel penawaran belum deal bisa langsung batal tanpa penegasan pending", async () => {
    const tool = tools.find((candidate) => candidate.name === "deal.adjust");
    expect(tool).toBeDefined();
    const output = await tool!.handler(
      { action: "cancel", species: "kembung" },
      { actorId: "user-mitra", role: "mitra", runId: crypto.randomUUID() },
    );
    expect(output).toBe("Baik, penawaran kembungnya sudah saya batalkan ya, Pak/Bu.");
    expect(output).not.toContain("Belum dieksekusi");
  });

  test("validasi deal.adjust dan deals.receivables fail-closed, policy shared per peran", async () => {
    const adjust = tools.find((candidate) => candidate.name === "deal.adjust");
    const receivables = tools.find((candidate) => candidate.name === "deals.receivables");
    expect(adjust).toBeDefined();
    expect(receivables).toBeDefined();

    // Boolean tidak boleh jadi angka; field tak relevan per action ditolak.
    expect(
      adjust!.input.safeParse({ action: "weigh", species: "tongkol", actual_kg: true }).success,
    ).toBe(false);
    expect(
      adjust!.input.safeParse({ action: "pay", species: "tongkol", amount: true }).success,
    ).toBe(false);
    expect(adjust!.input.safeParse({ action: "weigh", species: "tongkol" }).success).toBe(false);
    expect(
      adjust!.input.safeParse({
        action: "weigh",
        species: "tongkol",
        actual_kg: 18,
        amount: 500000,
      }).success,
    ).toBe(false);
    expect(adjust!.input.safeParse({ action: "cancel" }).success).toBe(false);
    expect(
      adjust!.input.safeParse({ action: "cancel", species: "tongkol", actual_kg: 18 }).success,
    ).toBe(false);
    expect(adjust!.input.safeParse({ action: "pay", amount: 500000 }).success).toBe(false);
    expect(adjust!.input.safeParse({ action: "pay", species: "tongkol" }).success).toBe(false);
    expect(
      adjust!.input.safeParse({ action: "pay", species: "tongkol", amount: "lima ratus" }).success,
    ).toBe(false);
    expect(receivables!.input.safeParse({ partner_name: "  " }).success).toBe(false);
    expect(receivables!.input.safeParse({ partner_id: "partner-1" }).success).toBe(false);

    // Idempotency stabil untuk input sama walau kapitalisasi spesies beda.
    const input = adjust!.input.parse({ action: "pay", species: "Tongkol", amount: 500000 });
    const same = adjust!.input.parse({ action: "pay", species: "tongkol", amount: "500000" });
    expect(adjust!.idempotencyKey!(input)).toBe(adjust!.idempotencyKey!(same));

    for (const role of ["pelelang", "mitra"] as const) {
      await expect(
        assertAllowed(adjust!, input, { actorId: "user-1", role, runId: crypto.randomUUID() }),
      ).resolves.toBeUndefined();
      await expect(
        assertAllowed(receivables!, {}, { actorId: "user-1", role, runId: crypto.randomUUID() }),
      ).resolves.toBeUndefined();
    }
    await expect(
      assertAllowed(adjust!, input, {
        actorId: "agent-1",
        role: "agent",
        runId: crypto.randomUUID(),
      }),
    ).rejects.toThrow(/tidak tersedia untuk peran agent/);
    expect(calls).toHaveLength(0);
  });

  test("action.request menyiapkan konfirmasi manusia dan tidak mengeksekusi aksi", async () => {
    const tool = tools.find((candidate) => candidate.name === "action.request");
    expect(tool).toBeDefined();
    const output = await tool!.handler(
      { kind: "allocation.approve", allocation_id: "alloc-1" },
      { actorId: "user-pelelang", role: "pelelang", runId: crypto.randomUUID() },
    );
    expect(output).toContain("Permintaan konfirmasi disiapkan");
    expect(output).toContain("membalas YA");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/agent/confirmations",
    ]);
    expect(calls[0]?.body).toEqual({
      kind: "allocation.approve",
      payload: { allocation_id: "alloc-1" },
    });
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
