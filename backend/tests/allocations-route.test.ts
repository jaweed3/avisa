import { beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { offers } from "../src/db/schema";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { saveAgentRun } from "../src/modules/agent-log/service";
import { loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();

async function resetDomain() {
  await resetTestDb();
}

describe("proteksi autentikasi route (envelope v1)", () => {
  const app = createApp();

  // Health 503 saat DB mati adalah perilaku benar; test ini butuh DB hidup.
  test.skipIf(!dbUp)("GET /api/health tetap publik dengan envelope snake_case", async () => {
    const res = await app.handle(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { db: boolean; ai_service: boolean; llm: boolean };
    };
    expect(body.success).toBe(true);
    expect(typeof body.data.db).toBe("boolean");
    expect(typeof body.data.ai_service).toBe("boolean");
    expect(typeof body.data.llm).toBe("boolean");
  });

  test("respons API membawa header keamanan", async () => {
    const res = await app.handle(new Request("http://localhost/api/partners"));
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  test("endpoint operasional menolak akses tanpa session cookie (401 UNAUTHENTICATED)", async () => {
    const endpoints = [
      "/api/partners",
      "/api/supply",
      "/api/demands",
      "/api/allocations",
      "/api/offers",
      "/api/deals",
      "/api/reports/daily",
      "/api/agent/runs",
      "/api/agent/trace",
    ];
    for (const path of endpoints) {
      const res = await app.handle(new Request(`http://localhost${path}`));
      expect(res.status).toBe(401);
      const body = (await res.json()) as { success: boolean; code: string };
      expect(body.success).toBe(false);
      expect(body.code).toBe("UNAUTHENTICATED");
    }
  });
});

describe.skipIf(!dbUp)("RBAC, endpoint [PLANNED], dan metrik Proposal §F", () => {
  const app = createApp();
  beforeEach(resetDomain);

  test("mitra ditolak di endpoint pelelang (403 FORBIDDEN_ROLE)", async () => {
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    for (const path of [
      "/api/supply",
      "/api/allocations",
      "/api/reports/daily",
      "/api/agent/runs",
      "/api/agent/trace",
    ]) {
      const res = await app.handle(
        new Request(`http://localhost${path}`, { headers: { cookie: mitraCookie } }),
      );
      expect(res.status).toBe(403);
      const body = (await res.json()) as { success: boolean; code: string };
      expect(body.success).toBe(false);
      expect(body.code).toBe("FORBIDDEN_ROLE");
    }
  });

  test("PATCH /api/allocations/:id/lines revisi draft dan tolak kapasitas/sudah approved", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);

    const listRes = await app.handle(
      new Request("http://localhost/api/allocations", { headers: { cookie: pelelangCookie } }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      success: boolean;
      data: {
        items: Array<{
          id: string;
          items: Array<{ id: string; partner_name: string; species: string | null }>;
        }>;
      };
    };
    const bahariLine = listBody.data.items[0]?.items.find(
      (line) => line.partner_name === "Resto Bahari" && line.species === "tongkol",
    );
    expect(bahariLine).toBeDefined();

    // Revisi valid
    const reviseRes = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/lines`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({
          items: [{ line_id: bahariLine?.id, kg: 50, price_per_kg: 31500 }],
        }),
      }),
    );
    expect(reviseRes.status).toBe(200);
    const reviseBody = (await reviseRes.json()) as {
      success: boolean;
      data: { allocation: { items: Array<{ id: string; kg: number; price_per_kg: number }> } };
    };
    const updatedLine = reviseBody.data.allocation.items.find((i) => i.id === bahariLine?.id);
    expect(updatedLine?.kg).toBe(50);
    expect(updatedLine?.price_per_kg).toBe(31500);

    // Melebihi kapasitas Resto Bahari (60 kg)
    const overCapRes = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/lines`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({
          items: [{ line_id: bahariLine?.id, kg: 999 }],
        }),
      }),
    );
    expect(overCapRes.status).toBe(409);
    expect(((await overCapRes.json()) as { code: string }).code).toBe("CAPACITY_EXCEEDED");

    // Setelah approved tidak boleh direvisi lagi
    await approveAllocation(plan.id);
    const afterApproveRes = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/lines`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ items: [{ line_id: bahariLine?.id, kg: 40 }] }),
      }),
    );
    expect(afterApproveRes.status).toBe(409);
    expect(((await afterApproveRes.json()) as { code: string }).code).toBe(
      "INVALID_STATE_TRANSITION",
    );
  });

  test("redistribusi manual, filter offer mitra, laporan §F, dan trace seragam", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");

    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);

    const mitraOffersRes = await app.handle(
      new Request("http://localhost/api/offers?partner_id=partner-resto-layar", {
        headers: { cookie: mitraCookie },
      }),
    );
    expect(mitraOffersRes.status).toBe(200);
    const mitraOffersBody = (await mitraOffersRes.json()) as {
      success: boolean;
      data: { items: Array<{ id: string; partner_id: string }> };
    };
    expect(mitraOffersBody.success).toBe(true);
    expect(mitraOffersBody.data.items.length).toBeGreaterThan(0);
    expect(
      mitraOffersBody.data.items.every((offer) => offer.partner_id === "partner-resto-bahari"),
    ).toBe(true);

    const offerId = mitraOffersBody.data.items[0]?.id ?? "";
    const rejectRes = await app.handle(
      new Request(`http://localhost/api/offers/${offerId}/respond`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: mitraCookie },
        body: JSON.stringify({ action: "reject" }),
      }),
    );
    expect(rejectRes.status).toBe(200);
    const rejectBody = (await rejectRes.json()) as {
      data: { redistributed: { id: string } | null };
    };

    // Guardrail anti double-redistribute: offer yang sudah dialihkan saat reject ditolak 409
    const redistRes = await app.handle(
      new Request(`http://localhost/api/offers/${offerId}/redistribute`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    if (rejectBody.data.redistributed) {
      expect(redistRes.status).toBe(409);
      expect(((await redistRes.json()) as { code: string }).code).toBe("INVALID_STATE_TRANSITION");
    } else {
      expect(redistRes.status).toBe(200);
    }

    // Guardrail #2: offer pada alokasi draft ditolak APPROVAL_GATE_LOCKED
    const draftPlan = await planAllocation([batch.id]);
    const fakeOfferId = "00000000-0000-4000-8000-000000000099";
    await getDb()
      .insert(offers)
      .values({
        id: fakeOfferId,
        allocationId: draftPlan.id,
        batchId: batch.id,
        partnerId: "partner-resto-bahari",
        kg: 10,
        pricePerKg: 32000,
        status: "rejected",
        deadlineAt: new Date(Date.now() + 60_000),
      });
    const blockedRes = await app.handle(
      new Request(`http://localhost/api/offers/${fakeOfferId}/redistribute`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(blockedRes.status).toBe(409);
    expect(((await blockedRes.json()) as { code: string }).code).toBe("APPROVAL_GATE_LOCKED");

    // Laporan §F (hapus fake offer dulu agar compliance = 0 pada alur sah)
    await getDb().delete(offers);
    const reportRes = await app.handle(
      new Request("http://localhost/api/reports/daily", { headers: { cookie: pelelangCookie } }),
    );
    expect(reportRes.status).toBe(200);
    const reportBody = (await reportRes.json()) as {
      success: boolean;
      data: {
        allocation_speed_minutes: number;
        absorption_rate_pct: number;
        avg_diff_vs_yesterday: number;
        avg_diff_vs_tengkulak: number;
        unapproved_offers_sent: number;
      };
    };
    expect(reportBody.success).toBe(true);
    expect(reportBody.data.unapproved_offers_sent).toBe(0);
    expect(typeof reportBody.data.absorption_rate_pct).toBe("number");
    expect(typeof reportBody.data.allocation_speed_minutes).toBe("number");

    // GET /api/agent/runs & GET /api/agent/trace seragam { run, trace }
    const runsRes = await app.handle(
      new Request("http://localhost/api/agent/runs", { headers: { cookie: pelelangCookie } }),
    );
    expect(runsRes.status).toBe(200);
    expect(
      Array.isArray(((await runsRes.json()) as { data: { items: unknown[] } }).data.items),
    ).toBe(true);

    const traceRes = await app.handle(
      new Request(`http://localhost/api/agent/trace?allocation_id=${plan.id}`, {
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(traceRes.status).toBe(200);
    const traceBody = (await traceRes.json()) as {
      success: boolean;
      data: { run: unknown; trace: unknown[] };
    };
    expect(traceBody.success).toBe(true);
    expect(Array.isArray(traceBody.data.trace)).toBe(true);
  });

  test("POST /api/allocations/:id/offers/send menghormati approval gate dan idempoten", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 100, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);

    const blocked = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/offers/send`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as { code: string }).code).toBe("APPROVAL_GATE_LOCKED");

    await approveAllocation(plan.id);
    const first = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/offers/send`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as {
      success: boolean;
      data: { items: Array<{ id: string }> };
    };
    expect(firstBody.success).toBe(true);
    expect(firstBody.data.items.length).toBeGreaterThan(0);

    const second = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/offers/send`, {
        method: "POST",
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as { data: { items: Array<{ id: string }> } };
    expect(secondBody.data.items.map((offer) => offer.id)).toEqual(
      firstBody.data.items.map((offer) => offer.id),
    );
  });

  test("trace run agen yang ditulis backend tersimpan dan terbaca lewat agent/trace", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const runId = crypto.randomUUID();
    await saveAgentRun({
      runId,
      goal: "cek supply",
      tasks: [{ label: "Lihat supply", tool: "supply.list", status: "done" }],
      status: "done",
      trace: [
        {
          step: 1,
          tool: "supply.list",
          thinking: "Cek stok hari ini.",
          input: {},
          output: "batchId=batch-1",
          kind: "tool",
        },
        {
          step: 2,
          tool: "allocation.approve",
          thinking: "Coba approve sendiri.",
          input: {},
          output: "Tool ditolak: keputusan manusia.",
          kind: "guardrail",
          errorCode: "HUMAN_ONLY_TOOL",
        },
      ],
    });

    const res = await app.handle(
      new Request(`http://localhost/api/agent/trace?run_id=${runId}`, {
        headers: { cookie: pelelangCookie },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        run: { id: string; status: string } | null;
        trace: Array<{ tool: string; kind: string; error_code: string | null }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.run?.id).toBe(runId);
    expect(body.data.run?.status).toBe("done");
    const kinds = body.data.trace.map((item) => ({
      tool: item.tool,
      kind: item.kind,
      error_code: item.error_code,
    }));
    expect(kinds).toEqual([
      { tool: "supply.list", kind: "tool", error_code: null },
      { tool: "allocation.approve", kind: "guardrail", error_code: "HUMAN_ONLY_TOOL" },
    ]);
  });
});
