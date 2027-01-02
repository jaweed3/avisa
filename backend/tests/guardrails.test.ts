import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { assertSafeRuntimeConfig, env, loadEnv } from "../src/config/env";
import { getDb, pingDb } from "../src/db/client";
import { agentRuns, agentTrace, allocations, events } from "../src/db/schema";
import {
  approveAllocation,
  approveStaleAllocations,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { dailyReport } from "../src/modules/reporting/service";
import { runSchedulerTick } from "../src/workers/scheduler";
import { TEST_AUTH_PASSWORD, loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();

async function reset() {
  await resetTestDb({ resetRate: true });
}

describe("konfigurasi produksi fail-closed", () => {
  test("menolak default dev di produksi, lolos kalau semua aman", () => {
    const unsafe = loadEnv({ NODE_ENV: "production" });
    expect(() => assertSafeRuntimeConfig(unsafe)).toThrow(/BETTER_AUTH_SECRET/);
    const safe = loadEnv({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "s".repeat(48),
      DEMO_SEED_AUTH: "0",
      AI_SERVICE_KEY: "k".repeat(40),
      CORS_ORIGINS: "https://avisa.example.id",
      DB_PASSWORD: "rahasia-produksi-kuat",
      DB_ALLOW_PUBLIC_KEY_RETRIEVAL: "0",
    });
    expect(() => assertSafeRuntimeConfig(safe)).not.toThrow();
    const demo = loadEnv({
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "s".repeat(48),
      DEMO_SEED_AUTH: "1",
      AI_SERVICE_KEY: "k".repeat(40),
      CORS_ORIGINS: "https://avisa.example.id",
      DB_PASSWORD: "rahasia-produksi-kuat",
    });
    expect(() => assertSafeRuntimeConfig(demo)).toThrow(/DEMO_SEED_AUTH/);
  });

  test("development tidak diblokir", () => {
    expect(() => assertSafeRuntimeConfig(loadEnv({ NODE_ENV: "development" }))).not.toThrow();
  });
});

describe.skipIf(!dbUp)("guardrail runtime backend", () => {
  const app = createApp();
  beforeEach(reset);

  test("brute force login dibatasi 429 setelah 5 kegagalan", async () => {
    await app.handle(new Request("http://localhost/api/health"));
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await app.handle(
        new Request("http://localhost/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:5173" },
          body: JSON.stringify({ email: "pelelang@avisa.demo", password: "salah-terus" }),
        }),
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
    const blocked = await app.handle(
      new Request("http://localhost/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:5173" },
        body: JSON.stringify({ email: "pelelang@avisa.demo", password: TEST_AUTH_PASSWORD }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { code: string }).code).toBe("RATE_LIMITED");
  });

  test("validasi tugas agent: tool keputusan manusia ditolak 400", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const res = await app.handle(
      new Request("http://localhost/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({
          goal: "approve alokasi sendiri",
          tasks: [{ label: "Approve", tool: "allocation.approve" }],
        }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string; message: string };
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(body.message).toContain("allocation.approve");
  });

  test("goal kepanjangan ditolak 400", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const res = await app.handle(
      new Request("http://localhost/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ goal: "x".repeat(2500) }),
      }),
    );
    expect(res.status).toBe(400);
  });

  test("rate limit run agent 429 setelah 10 panggilan per user", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    // Test tidak boleh bergantung pada ai-service hidup: arahkan ke port mati supaya
    // 10 percobaan pertama gagal cepat (bukan menunggu LLM) dan yang ke-11 kena limit.
    const originalAiUrl = env.AI_SERVICE_URL;
    (env as { AI_SERVICE_URL: string }).AI_SERVICE_URL = "http://127.0.0.1:9";
    try {
      let lastStatus = 0;
      for (let attempt = 0; attempt < 11; attempt++) {
        const res = await app.handle(
          new Request("http://localhost/api/agent/run", {
            method: "POST",
            headers: { "content-type": "application/json", cookie: pelelangCookie },
            body: JSON.stringify({ goal: "cek supply hari ini" }),
          }),
        );
        lastStatus = res.status;
        if (attempt < 10) expect(res.status).not.toBe(429);
      }
      expect(lastStatus).toBe(429);
    } finally {
      (env as { AI_SERVICE_URL: string }).AI_SERVICE_URL = originalAiUrl;
    }
  });

  test("kill switch AGENT_ENABLED=0 menolak /agent/run dengan 503 AGENT_DISABLED", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const original = env.AGENT_ENABLED;
    (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = false;
    try {
      const res = await app.handle(
        new Request("http://localhost/api/agent/run", {
          method: "POST",
          headers: { "content-type": "application/json", cookie: pelelangCookie },
          body: JSON.stringify({ goal: "cek supply hari ini" }),
        }),
      );
      expect(res.status).toBe(503);
      expect(((await res.json()) as { code: string }).code).toBe("AGENT_DISABLED");
    } finally {
      (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = original;
    }
  });

  test("Idempotency-Key mengembalikan respons pertama, key beda route ditolak 409", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    const headers = {
      "content-type": "application/json",
      cookie: pelelangCookie,
      "idempotency-key": "approve-plan-key-1",
    };

    const first = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/approve`, {
        method: "POST",
        headers,
      }),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();

    const second = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/approve`, {
        method: "POST",
        headers,
      }),
    );
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(firstBody);
    // Hanya satu set offer yang benar-benar terbit.
    expect((await listOffers()).length).toBeGreaterThan(0);

    const mismatch = await app.handle(
      new Request(`http://localhost/api/allocations/${plan.id}/offers/send`, {
        method: "POST",
        headers,
      }),
    );
    expect(mismatch.status).toBe(409);
    expect(((await mismatch.json()) as { code: string }).code).toBe("IDEMPOTENCY_CONFLICT");
  });

  test("approve-negotiation: butuh confirm true, hanya pelelang, kunci deal di harga nego", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const mitraCookie = await loginCookie(app, "segar@avisa.demo");
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 200, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer pasar segar tidak terbentuk");
    const nego = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    expect(nego.status).toBe("negotiating");

    const noConfirm = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/approve-negotiation`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ decision: "accept" }),
      }),
    );
    expect(noConfirm.status).toBe(400);

    const mitra = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/approve-negotiation`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: mitraCookie },
        body: JSON.stringify({ decision: "accept", confirm: true }),
      }),
    );
    expect(mitra.status).toBe(403);

    const accepted = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/approve-negotiation`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: pelelangCookie,
          "x-agent-run-id": "run-uji-1",
        },
        body: JSON.stringify({ decision: "accept", confirm: true }),
      }),
    );
    expect(accepted.status).toBe(200);
    const body = (await accepted.json()) as {
      data: { deal: { price_per_kg: number; partner_id: string } | null };
    };
    expect(body.data.deal?.price_per_kg).toBe(20000);

    // Audit: event keputusan mencatat aktor & run id dari header korelasi agent.
    const auditRow = await getDb()
      .select()
      .from(events)
      .where(eq(events.type, "offer.negotiation_decided"));
    expect(auditRow).toHaveLength(1);
    expect(auditRow[0]?.runId).toBe("run-uji-1");
    expect(auditRow[0]?.actorRole).toBe("pelelang");
    expect(auditRow[0]?.actorId).toBeTruthy();
  });

  test("auto-approve mati secara default; aktif eksplisit + event + notifikasi + laporan", async () => {
    const [batch] = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await getDb()
      .update(allocations)
      .set({ createdAt: new Date(Date.now() - 3 * 60 * 60_000) })
      .where(eq(allocations.id, plan.id));

    const tickOff = await runSchedulerTick({ now: new Date() });
    expect(tickOff.autoApproved).toBe(0);
    const stillDraft = (await getDb().select().from(allocations)).find((row) => row.id === plan.id);
    expect(stillDraft?.status).toBe("draft");

    const result = await approveStaleAllocations({
      minutes: 60,
      now: new Date(Date.now() + 10 * 60_000),
    });
    expect(result.approved).toContain(plan.id);
    const autoEvents = await getDb()
      .select()
      .from(events)
      .where(eq(events.type, "allocation.auto_approved"));
    expect(autoEvents).toHaveLength(1);
    const report = await dailyReport();
    expect(report.autoApprovedAllocations).toBeGreaterThanOrEqual(1);
    const outboxRows = await getDb().execute(
      "SELECT COUNT(*) AS total FROM outbox WHERE dedupe_key LIKE 'auto-approve:%'" as never,
    );
    expect(
      Number((outboxRows as unknown as Array<Array<{ total: number }>>)[0]?.[0]?.total),
    ).toBeGreaterThan(0);
  });

  test("audio tipe tidak didukung ditolak AUDIO_INVALID di backend", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "catatan.txt", { type: "text/plain" }),
    );
    const res = await app.handle(
      new Request("http://localhost/api/batches/intake-audio", {
        method: "POST",
        headers: { cookie: pelelangCookie },
        body: form,
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("AUDIO_INVALID");
  });

  test("gambar nota tipe tidak didukung ditolak IMAGE_INVALID di backend", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const form = new FormData();
    form.append(
      "file",
      new File([new Uint8Array([1, 2, 3])], "catatan.txt", { type: "text/plain" }),
    );
    const res = await app.handle(
      new Request("http://localhost/api/batches/intake-image", {
        method: "POST",
        headers: { cookie: pelelangCookie },
        body: form,
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("IMAGE_INVALID");
  });

  test("intake gambar tanpa field file ditolak IMAGE_FILE_REQUIRED di backend", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const form = new FormData();
    const res = await app.handle(
      new Request("http://localhost/api/batches/intake-image", {
        method: "POST",
        headers: { cookie: pelelangCookie },
        body: form,
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("IMAGE_FILE_REQUIRED");
  });

  test("retensi jejak agent dibersihkan scheduler, usage & aktor tersimpan di agent_runs", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const runId = crypto.randomUUID();
    await app.handle(
      new Request("http://localhost/api/health", { headers: { cookie: pelelangCookie } }),
    );
    await getDb()
      .insert(agentRuns)
      .values({
        id: runId,
        goal: "uji retensi",
        tasks: [],
        status: "done",
        actorRole: "pelelang",
        actorId: "user-uji",
        usage: { input_tokens: 10, output_tokens: 5 },
      });
    await getDb()
      .insert(agentTrace)
      .values({
        id: crypto.randomUUID(),
        runId,
        step: 1,
        tool: "agent.final",
        thinking: "",
        input: {},
        output: "selesai",
        createdAt: new Date(Date.now() - 90 * 24 * 60 * 60_000),
      });

    const tick = await runSchedulerTick({ now: new Date() });
    expect(tick.tracePurged).toBeGreaterThanOrEqual(1);
    const rows = await getDb().select().from(agentRuns).where(eq(agentRuns.id, runId));
    expect(rows[0]?.usage).toEqual({ input_tokens: 10, output_tokens: 5 });
    expect(rows[0]?.actorRole).toBe("pelelang");
  });

  test("respond menolak approved_by_pelelang dan tidak bisa accept nego eskalasi", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const [batch] = await confirmBatches([
      { species: "tongkol", kg: 200, grade: "A", ice: "aman" },
    ]);
    if (!batch) throw new Error("batch kosong");
    const plan = await planAllocation([batch.id]);
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer pasar segar tidak terbentuk");
    const nego = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    expect(nego.status).toBe("negotiating");

    const withFlag = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/respond`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ action: "accept", approved_by_pelelang: true }),
      }),
    );
    expect(withFlag.status).toBe(400);
    expect(((await withFlag.json()) as { code: string }).code).toBe("VALIDATION_ERROR");

    const plainAccept = await app.handle(
      new Request(`http://localhost/api/offers/${offer.id}/respond`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ action: "accept" }),
      }),
    );
    expect(plainAccept.status).toBe(409);
    expect(((await plainAccept.json()) as { code: string }).code).toBe(
      "ESCALATED_NEGOTIATION_LOCKED",
    );
  });

  test("payload dengan field tak dikenal ditolak schema strict", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const res = await app.handle(
      new Request("http://localhost/api/batches/intake", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: pelelangCookie },
        body: JSON.stringify({ text: "tongkol 10 kilo", role: "pelelang" }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
