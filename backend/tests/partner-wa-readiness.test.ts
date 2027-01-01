import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import { setPartnerPhone } from "../src/db/repo/partners";
import { upsertWaAccount } from "../src/db/repo/wa";
import { SEED_PARTNERS } from "../src/db/seed";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import {
  approveAllocation,
  approveStaleAllocations,
  confirmBatches,
  createManualAllocation,
  getAllocation,
  listAllocations,
  planAllocation,
} from "../src/modules/allocation/service";
import { listOffers, redistributeOffer, respondOffer } from "../src/modules/offers/service";
import { loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const originalMode = process.env.WA_MODE;
const app = createApp();

async function reset() {
  await resetTestDb({ reseedPartners: true });
}

/** Jalankan promise yang seharusnya gagal lalu kembalikan kode mesin + pesannya. */
async function errorOf(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
    return { message: "" };
  } catch (error) {
    return {
      code: (error as { code?: string }).code,
      message: error instanceof Error ? error.message : "",
    };
  }
}

/** Ikat nomor WhatsApp unik untuk daftar mitra tertentu. */
async function bindPhones(partnerIds: string[]): Promise<void> {
  const db = getDb();
  for (let i = 0; i < partnerIds.length; i++) {
    const partnerId = partnerIds[i];
    if (!partnerId) continue;
    await setPartnerPhone(db, partnerId, `0812000000${i}`);
  }
}

async function confirmBatch(kg: number) {
  const [batch] = await confirmBatches([{ species: "kakap", kg, grade: "A", ice: "aman" }]);
  if (!batch) throw new Error("batch kosong");
  return batch;
}

function patchPartnerPhone(partnerId: string, phone: string | null, cookie: string) {
  return app.handle(
    new Request(`http://localhost/api/partners/${partnerId}`, {
      method: "PATCH",
      headers: {
        cookie,
        "content-type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({ phone }),
    }),
  );
}

describe.skipIf(!dbUp)("kesiapan nomor WhatsApp mitra sebelum penawaran terbit", () => {
  beforeEach(reset);

  afterEach(() => {
    if (originalMode === undefined) delete process.env.WA_MODE;
    else process.env.WA_MODE = originalMode;
  });

  test("mode simulated: penawaran tetap terbit walau mitra belum punya nomor WhatsApp", async () => {
    delete process.env.WA_MODE;
    const batch = await confirmBatch(100);
    const plan = await planAllocation([batch.id]);
    expect(plan.items.length).toBeGreaterThan(0);

    const approval = await approveAllocation(plan.id);
    expect(approval.offers).toHaveLength(plan.items.length);
  });

  test("mode baileys: rencana alokasi otomatis melewati mitra yang nomornya belum siap", async () => {
    process.env.WA_MODE = "baileys";
    await bindPhones(["partner-resto-bahari"]);
    const batch = await confirmBatch(100);

    const plan = await planAllocation([batch.id]);
    expect(plan.items.map((item) => item.partnerId)).toEqual(["partner-resto-bahari"]);
    const approval = await approveAllocation(plan.id);
    expect(approval.offers).toHaveLength(1);
  });

  test("mode baileys: semua mitra punya nomor WhatsApp -> rencana & penawaran terbit normal", async () => {
    process.env.WA_MODE = "baileys";
    await bindPhones(SEED_PARTNERS.map((partner) => partner.id));
    const batch = await confirmBatch(100);

    const plan = await planAllocation([batch.id]);
    expect(plan.items.length).toBeGreaterThan(0);
    const approval = await approveAllocation(plan.id);
    expect(approval.offers).toHaveLength(plan.items.length);
  });

  test("mode baileys: approve ditolak eksplisit PARTNER_WA_MISSING bila nomor mitra hilang setelah draft", async () => {
    const batch = await confirmBatch(100);
    const plan = await planAllocation([batch.id]); // draft disusun saat mode simulated
    const firstPartnerName = plan.items[0]?.partnerName ?? "";
    expect(firstPartnerName.length).toBeGreaterThan(0);

    process.env.WA_MODE = "baileys";
    const approve = await errorOf(approveAllocation(plan.id));
    expect(approve.code).toBe("PARTNER_WA_MISSING");
    expect(approve.message).toContain(firstPartnerName);
    expect(approve.message).toContain("nomor WhatsApp belum terdaftar");

    // Tidak boleh ada offer "sent" yatim, dan alokasi tetap draft (transaksi dibatalkan).
    expect(await listOffers()).toHaveLength(0);
    expect((await getAllocation(plan.id))?.status).toBe("draft");
  });

  test("mode baileys: nomor terdaftar tapi akun WA belum terverifikasi -> PARTNER_WA_UNVERIFIED", async () => {
    const db = getDb();
    const batch = await confirmBatch(100);
    const plan = await planAllocation([batch.id]); // draft disusun saat mode simulated
    const target = plan.items[0];
    if (!target) throw new Error("rencana kosong");

    // Mitra lain diberi nomor supaya satu-satunya masalah adalah akun WA target yang pending.
    await bindPhones(
      plan.items.map((item) => item.partnerId).filter((id) => id !== target.partnerId),
    );
    await setPartnerPhone(db, target.partnerId, "081234567890");
    await upsertWaAccount(db, {
      phone: "6281234567890",
      role: "mitra",
      userId: "user-pending",
      partnerId: target.partnerId,
      method: "otp",
      status: "pending",
    });

    process.env.WA_MODE = "baileys";
    expect((await errorOf(approveAllocation(plan.id))).code).toBe("PARTNER_WA_UNVERIFIED");
    expect(await listOffers()).toHaveLength(0);
  });

  test("mode baileys: alokasi manual ke mitra tanpa nomor ditolak sejak awal", async () => {
    process.env.WA_MODE = "baileys";
    const batch = await confirmBatch(40);

    const manual = await errorOf(
      createManualAllocation([
        { batchId: batch.id, partnerId: "partner-resto-bahari", kg: 40, pricePerKg: 30000 },
      ]),
    );
    expect(manual.code).toBe("PARTNER_WA_MISSING");
    expect(await listAllocations()).toHaveLength(0);
  });

  test("mode baileys: penolakan offer tanpa kandidat bernomor tetap sukses dan memberi tahu pelelang", async () => {
    process.env.WA_MODE = "baileys";
    const batch = await confirmBatch(40);
    await bindPhones(["partner-resto-bahari"]);
    const allocation = await createManualAllocation([
      { batchId: batch.id, partnerId: "partner-resto-bahari", kg: 40, pricePerKg: 30000 },
    ]);
    const approval = await approveAllocation(allocation.id);
    const offer = approval.offers[0];
    if (!offer) throw new Error("offer kosong");

    // Mitra lain (kandidat redistribusi) belum punya nomor -> reject tidak boleh gagal.
    const outcome = await respondOffer(offer.id, { action: "reject" });
    expect(outcome.status).toBe("rejected");
    if (outcome.status !== "rejected") throw new Error("seharusnya rejected");
    expect(outcome.redistributed).toBeNull();

    const notice = await findOutboxByDedupeKey(getDb(), `wa-blocked:${offer.id}`);
    expect(notice?.partnerId).toBe(PELELANG_ID);
    expect(notice?.text).toContain("belum punya nomor WhatsApp terdaftar");
    // Tidak ada offer baru yang terbit untuk mitra tanpa nomor.
    expect(await listOffers()).toHaveLength(1);
  });

  test("mode baileys: aturan cadangan yang terblokir nomor WA memberi tahu pelelang", async () => {
    const batch = await confirmBatch(60);
    const plan = await planAllocation([batch.id]); // draft disusun saat mode simulated
    expect(plan.items.length).toBeGreaterThan(0);
    process.env.WA_MODE = "baileys";

    const later = new Date(Date.now() + 60 * 60_000);
    const result = await approveStaleAllocations({ now: later, minutes: 1 });
    expect(result.approved).toHaveLength(0);
    expect(result.skipped[0]?.allocationId).toBe(plan.id);
    expect(result.skipped[0]?.reason).toContain("nomor WhatsApp belum terdaftar");

    const notice = await findOutboxByDedupeKey(getDb(), `auto-approve-blocked:${plan.id}`);
    expect(notice?.partnerId).toBe(PELELANG_ID);
    expect(notice?.text).toContain("nomor WhatsApp belum terdaftar");
    expect(await listOffers()).toHaveLength(0);
  });

  test("mode baileys: redistribusi manual ke mitra tanpa nomor ditolak eksplisit", async () => {
    process.env.WA_MODE = "baileys";
    const batch = await confirmBatch(40);
    await bindPhones(["partner-resto-bahari", "partner-pasar-segar"]);
    // Dua baris supaya alokasi tetap approved setelah satu offer ditolak (belum selesai).
    const allocation = await createManualAllocation([
      { batchId: batch.id, partnerId: "partner-resto-bahari", kg: 20, pricePerKg: 30000 },
      { batchId: batch.id, partnerId: "partner-pasar-segar", kg: 20, pricePerKg: 30000 },
    ]);
    const approval = await approveAllocation(allocation.id);
    const offer = approval.offers.find((item) => item.partnerId === "partner-resto-bahari");
    if (!offer) throw new Error("offer kosong");

    await respondOffer(offer.id, { action: "reject" });

    const manual = redistributeOffer(offer.id, undefined, { partnerId: "partner-resto-layar" });
    expect((await errorOf(manual)).code).toBe("PARTNER_WA_MISSING");
    // Offer belum berpindah: tetap dua offer awal, tidak ada offer baru untuk mitra tanpa nomor.
    const offers = await listOffers();
    expect(offers).toHaveLength(2);
    expect(offers.some((item) => item.partnerId === "partner-resto-layar")).toBe(false);
  });

  test("PATCH /api/partners/:id (pelelang) melengkapi nomor mitra sehingga approve bisa jalan", async () => {
    const batch = await confirmBatch(100);
    const plan = await planAllocation([batch.id]); // draft disusun saat mode simulated
    const partnerIds = [...new Set(plan.items.map((item) => item.partnerId))];
    expect(partnerIds.length).toBeGreaterThan(0);

    process.env.WA_MODE = "baileys";
    expect((await errorOf(approveAllocation(plan.id))).code).toBe("PARTNER_WA_MISSING");

    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    const asMitra = await patchPartnerPhone(partnerIds[0]!, "628120000011", mitraCookie);
    expect(asMitra.status).toBe(403);
    expect(((await asMitra.json()) as { code: string }).code).toBe("FORBIDDEN_ROLE");

    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    for (let i = 0; i < partnerIds.length; i++) {
      const res = await patchPartnerPhone(partnerIds[i]!, `6281200000${i}`, pelelangCookie);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { data: { partner: { phone: string } } };
      expect(body.data.partner.phone).toBe(`6281200000${i}`);
    }

    const approval = await approveAllocation(plan.id);
    expect(approval.offers).toHaveLength(plan.items.length);
  });
});
