import { beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import { offers as offersTable, outbox, waPendingActions } from "../src/db/schema";
import { ACTOR_TOKEN_HEADER, signActorToken } from "../src/lib/actor-token";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals, settleDeal } from "../src/modules/deals/service";
import { listOffers, respondOffer } from "../src/modules/offers/service";
import { getDayReport } from "../src/modules/reporting/service";
import { resolveWaActor } from "../src/modules/wa/identity";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import {
  createPendingAction,
  handlePendingReply,
  listPendingActions,
} from "../src/modules/wa/pending";
import type { AuthActor } from "../src/lib/auth-guard";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PELELANG_PHONE = "6281299998888";
const PARTNER = "partner-pasar-segar";
const PARTNER_PHONE = "6285143396221";

const PELELANG: AuthActor = {
  userId: "user-pelelang",
  email: "",
  name: "Pelelang TPI",
  role: "pelelang",
  partnerId: null,
};
const MITRA: AuthActor = {
  userId: "user-pasar-segar",
  email: "",
  name: "Pasar Segar",
  role: "mitra",
  partnerId: PARTNER,
};

async function reset() {
  await resetTestDb({ resetRate: true });
  const db = getDb();
  await setPartnerPhone(db, PARTNER, null);
}

async function draftAllocation() {
  const batches = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(batches.map((b) => b.id));
  const offersBefore = (await listOffers()).length;
  return { plan, offersBefore };
}

async function settledDealPaidPartly() {
  const { plan } = await draftAllocation();
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find((o) => o.partnerId === PARTNER && o.kg > 0);
  if (!offer) throw new Error("offer pasar-segar tidak terbentuk");
  const outcome = await respondOffer(offer.id, { action: "accept" }, PARTNER);
  if (outcome.status !== "accepted") throw new Error("offer tidak diterima");
  const deal = outcome.deal;
  const half = Math.round(deal.receivable / 2);
  await settleDeal(deal.id, deal.kg, half);
  return { deal, half };
}

function recordingRunner(text = "Baik, saya bantu siapkan.") {
  const calls: Array<{ goal: string; actor: AuthActor }> = [];
  return {
    calls,
    runner: async (actor: AuthActor, input: { goal: string }) => {
      calls.push({ actor, goal: input.goal });
      return { text, source: "llm", run_id: "run-konfirmasi" };
    },
  };
}

describe.skipIf(!dbUp)("permintaan konfirmasi manusia", () => {
  beforeEach(reset);

  test("permintaan disimpan pending dengan ringkasan manusia dan TTL 10 menit", async () => {
    const { plan } = await draftAllocation();
    const pending = await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    expect(pending.status).toBe("pending");
    expect(pending.summary).toContain("Setujui rencana alokasi");
    expect(pending.summary).toContain("120 kg");
    const ttlMinutes = (pending.expiresAt.getTime() - Date.now()) / 60_000;
    expect(ttlMinutes).toBeGreaterThan(8);
    expect(ttlMinutes).toBeLessThanOrEqual(10);

    // Permintaan identik dipakai ulang, tidak menumpuk.
    const again = await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    expect(again.id).toBe(pending.id);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
  });

  test("balasan YA menjalankan approval sebagai keputusan manusia", async () => {
    const { plan, offersBefore } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const outcome = await handlePendingReply(PELELANG, "ya, setuju");
    expect(outcome.handled).toBe(true);
    expect(outcome.action).toBe("confirm");
    expect(outcome.reply).toContain("Sudah dijalankan");
    expect((await listOffers()).length).toBeGreaterThan(offersBefore);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(0);
  });

  test("balasan BATAL membatalkan tanpa menyentuh domain", async () => {
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const outcome = await handlePendingReply(PELELANG, "batal");
    expect(outcome.action).toBe("cancel");
    expect(outcome.reply).toContain("dibatalkan");
    expect(await listOffers()).toHaveLength(0);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(0);
    const rows = await getDb()
      .select()
      .from(waPendingActions)
      .where(eq(waPendingActions.actorId, PELELANG.userId));
    expect(rows[0]?.status).toBe("cancelled");
  });

  test("dua permintaan menunggu: 'ya' ditanya balik, 'ya 1' menjalankan yang pertama", async () => {
    const { plan, offersBefore } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "report.closeDay",
      payload: {},
    });
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(2);

    const ask = await handlePendingReply(PELELANG, "ya");
    expect(ask.handled).toBe(true);
    expect(ask.action).toBe("ask");
    expect(ask.reply).toContain("2 hal yang menunggu");
    expect(ask.reply).toContain("ya <nomor>");
    expect(await listOffers()).toHaveLength(0);

    // Nomor mengikuti urutan daftar yang ditampilkan.
    const byKeyword = await handlePendingReply(PELELANG, "ya 1");
    expect(byKeyword.action).toBe("confirm");
    expect(byKeyword.reply).toContain("Sudah dijalankan");
    expect((await listOffers()).length).toBeGreaterThan(0);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
    void offersBefore;

    // Sisa satu: "ya" langsung menjalankan tutup hari.
    const close = await handlePendingReply(PELELANG, "ok lanjut");
    expect(close.action).toBe("confirm");
    expect(close.reply).toContain("Hari operasional");
    const report = await getDayReport();
    expect(report.closed).toBe(true);
  });

  test("permintaan kedaluwarsa ditolak dengan penjelasan, bukan dieksekusi", async () => {
    const { plan } = await draftAllocation();
    const created = await createPendingAction(
      PELELANG,
      { kind: "allocation.approve", payload: { allocation_id: plan.id } },
      new Date(Date.now() - 11 * 60_000),
    );
    expect(created.expiresAt.getTime()).toBeLessThan(Date.now());
    const outcome = await handlePendingReply(PELELANG, "ya");
    expect(outcome.handled).toBe(true);
    expect(outcome.reply).toContain("kedaluwarsa");
    expect(await listOffers()).toHaveLength(0);
  });

  test("pelunasan lanjutan (deal.pay) lewat balasan YA", async () => {
    const { deal, half } = await settledDealPaidPartly();
    expect(deal.receivable - half).toBeGreaterThan(0);
    await createPendingAction(PELELANG, {
      kind: "deal.pay",
      payload: { deal_id: deal.id, amount: deal.receivable - half },
    });
    const outcome = await handlePendingReply(PELELANG, "iya");
    expect(outcome.action).toBe("confirm");
    const paid = (await listDeals()).find((row) => row.id === deal.id);
    expect(paid?.outstanding).toBe(0);
    expect(paid?.paymentStatus).toBe("paid");
  });

  test("pesan biasa bukan balasan konfirmasi tidak dianggap konfirmasi", async () => {
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const outcome = await handlePendingReply(PELELANG, "kenapa ongkos turun hari ini?");
    expect(outcome.handled).toBe(false);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
  });

  test("kalimat konfirmasi intake tidak mengeksekusi pending lain", async () => {
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    for (const text of [
      "betul mas, simpan kakap 20 kilo itu, lalu susun rencana alokasinya",
      "ya betul, simpan cakalang 30 kilo itu saja",
      "ya, cek stok tongkol dulu",
      "ya kakap",
      "ya kakap 2 kilo",
      "ya jangan",
      "tidak 1 kilo kakapnya",
    ]) {
      const outcome = await handlePendingReply(PELELANG, text);
      expect(outcome.handled).toBe(false);
    }
    expect(await listOffers()).toHaveLength(0);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
  });

  test("dua balasan YA bersamaan hanya mengeksekusi sekali (klaim atomik)", async () => {
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const [a, b] = await Promise.all([
      handlePendingReply(PELELANG, "ya"),
      handlePendingReply(PELELANG, "ya"),
    ]);
    const confirms = [a, b].filter((outcome) => outcome.action === "confirm").length;
    expect(confirms).toBe(1);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(0);
  });

  test("payload deal.settle memakai satuan uang untuk paid_amount (bukan batas kg)", async () => {
    const pending = await createPendingAction(PELELANG, {
      kind: "deal.settle",
      payload: { deal_id: "deal-besar", actual_kg: 100, paid_amount: 2_500_000 },
    });
    expect(pending.payload.paid_amount).toBe(2_500_000);
    await expect(
      createPendingAction(PELELANG, {
        kind: "deal.settle",
        payload: { deal_id: "deal-besar", actual_kg: 100, paid_amount: 2_000_000_000 },
      }),
    ).rejects.toThrow("tidak valid");
  });

  test("permintaan milik pelelang tidak terlihat oleh mitra", async () => {
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const outcome = await handlePendingReply(MITRA, "ya");
    expect(outcome.handled).toBe(false);
    expect(await listPendingActions(MITRA.userId)).toHaveLength(0);
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
  });
});

describe.skipIf(!dbUp)("alur WhatsApp: agent menyiapkan, manusia membalas YA", () => {
  beforeEach(async () => {
    await reset();
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
  });

  test("router mengirim pesan 'ya' pelelang ke eksekusi konfirmasi dan membalas hasilnya", async () => {
    const { plan } = await draftAllocation();
    const resolved = await resolveWaActor(PELELANG_PHONE);
    if (!resolved) throw new Error("nomor pelelang tidak terpetakan");
    await createPendingAction(resolved.actor, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const { runner, calls } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-confirm-1", fromPhone: PELELANG_PHONE, text: "ya" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("confirmed");
    expect(calls).toHaveLength(0);
    const replies = (await getDb().select().from(outbox)).filter(
      (row) => row.dedupeKey === `reply:${result.inboundId}`,
    );
    const reply = replies.find((row) => row.partnerId === PELELANG_ID);
    expect(reply?.text).toContain("Sudah dijalankan");
    expect((await getDb().select().from(offersTable)).length).toBeGreaterThan(0);
  });

  test("pertanyaan biasa dari pelelang tetap diteruskan ke agent walau ada pending", async () => {
    const { plan } = await draftAllocation();
    const resolved = await resolveWaActor(PELELANG_PHONE);
    if (!resolved) throw new Error("nomor pelelang tidak terpetakan");
    await createPendingAction(resolved.actor, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const { runner, calls } = recordingRunner("Ini penjelasan agent.");
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-confirm-2", fromPhone: PELELANG_PHONE, text: "berapa sisa stok?" },
      { agentRunner: runner },
    );
    expect(result.action).toBe("agent");
    expect(calls).toHaveLength(1);
  });

  test("mitra tetap bisa menerima penawaran dengan 'ya' walau pelelang punya pending", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const { plan } = await draftAllocation();
    await createPendingAction(PELELANG, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    // Mitra belum punya offer (alokasi masih draft) -> 'ya' jatuh ke agent.
    const { runner } = recordingRunner("Belum ada penawaran untuk Anda.");
    const mitraNoOffer = await handleWhatsAppMessage(
      { waMessageId: "wa-confirm-3", fromPhone: PARTNER_PHONE, text: "ya" },
      { agentRunner: runner },
    );
    expect(mitraNoOffer.action).toBe("agent");
    // Pending milik pelelang tidak tersentuh.
    expect(await listPendingActions(PELELANG.userId)).toHaveLength(1);
  });

  test("endpoint POST /api/agent/confirmations menerima token aktor pelelang, menolak mitra", async () => {
    const app = createApp();
    const { plan } = await draftAllocation();
    const token = signActorToken(PELELANG, { channel: "wa" });
    const body = JSON.stringify({
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const okRes = await app.handle(
      new Request("http://localhost/api/agent/confirmations", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [ACTOR_TOKEN_HEADER]: token,
        },
        body,
      }),
    );
    expect(okRes.status).toBe(200);
    const payload = (await okRes.json()) as {
      data: { id: string; kind: string; summary: string; status: string };
    };
    expect(payload.data.kind).toBe("allocation.approve");
    expect(payload.data.status).toBe("pending");
    expect(payload.data.summary).toContain("Setujui rencana alokasi");

    const mitraToken = signActorToken(MITRA, { channel: "wa" });
    const forbidden = await app.handle(
      new Request("http://localhost/api/agent/confirmations", {
        method: "POST",
        headers: { "content-type": "application/json", [ACTOR_TOKEN_HEADER]: mitraToken },
        body,
      }),
    );
    expect(forbidden.status).toBe(403);
  });

  test("rencana alokasi tidak dobel: pesan domain rinci, balasan agent ack pendek", async () => {
    const resolved = await resolveWaActor(PELELANG_PHONE);
    if (!resolved) throw new Error("nomor pelelang tidak terpetakan");
    const runner = async () => {
      const { plan } = await draftAllocation();
      await createPendingAction(resolved.actor, {
        kind: "allocation.approve",
        payload: { allocation_id: plan.id },
      });
      return {
        text:
          "Siap Pak/Bu, tangkapan tercatat. Rencana alokasi: Resto Bahari 60 kg " +
          "di Rp30.000/kg, Pasar Segar 60 kg di Rp29.000/kg. Balas YA untuk menyetujui.",
        source: "llm",
        run_id: "run-rencana",
      };
    };
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-plan-dedupe-1", fromPhone: PELELANG_PHONE, text: "ya, catat dan susun" },
      { agentRunner: runner },
    );
    expect(result.action).toBe("agent");
    const rows = await getDb().select().from(outbox);
    const planMessages = rows.filter((row) => row.dedupeKey.startsWith("allocation-planned:"));
    expect(planMessages).toHaveLength(1);
    expect(planMessages[0]?.text).toContain("Rencana alokasi");
    const agentReply = rows.find((row) => row.dedupeKey === `wa-agent:${result.inboundId}`);
    expect(agentReply?.text).toContain("rencananya sudah saya kirim di pesan terpisah");
    expect(agentReply?.text).toContain("balas YA");
    expect(agentReply?.text).not.toContain("Resto Bahari 60 kg");
  });
});
