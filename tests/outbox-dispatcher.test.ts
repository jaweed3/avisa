import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { closeDb, getDb, pingDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { findOutboxByDedupeKey } from "../src/infra/db/repo/outbox";
import { setPartnerPhone } from "../src/infra/db/repo/partners";
import { outbox } from "../src/infra/db/schema";
import { seedPartners } from "../src/infra/db/seed";
import { flushOutbox } from "../src/modules/notifications/service";
import { normalizePhone } from "../src/infra/whatsapp/phone";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import { enqueueNotification } from "../src/modules/notifications/service";
import type { TextSender } from "../src/infra/whatsapp/transport";

const dbUp = await pingDb();
const MESSAGE_KEY = "test:outbox:1";

async function reset() {
  await migrate();
  await seedPartners();
  const db = getDb();
  for (const table of [
    "agent_trace",
    "agent_runs",
    "inbound_messages",
    "outbox",
    "events",
    "deals",
    "offers",
    "allocation_lines",
    "allocations",
    "batches",
  ]) {
    await db.execute(`DELETE FROM ${table}` as never);
  }
  // Nomor lokal supaya tiap test bisa menentukan sendiri siapa yang punya nomor.
  for (const id of ["partner-pasar-segar", "partner-resto-bahari", "partner-pengolah-pindang"]) {
    await setPartnerPhone(db, id, null);
  }
}

const originalMode = process.env.WA_MODE;
const originalPelelangPhone = process.env.WA_PELELANG_PHONE;

function fakeSender(record: Array<{ phone: string; text: string }>): TextSender {
  return {
    sendText: async (phone, text) => {
      record.push({ phone, text });
    },
  };
}

describe("normalizePhone", () => {
  test("buang non-digit dan ubah awalan 0 jadi 62", () => {
    expect(normalizePhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizePhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizePhone("6281234567890")).toBe("6281234567890");
  });
});

describe.skipIf(!dbUp)("outbox dan dispatcher WhatsApp", () => {
  beforeEach(reset);

  afterEach(() => {
    if (originalMode === undefined) delete process.env.WA_MODE;
    else process.env.WA_MODE = originalMode;
    if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
  });

  test("mode default simulated: pesan hanya dicatat, tidak masuk antrean kirim", async () => {
    delete process.env.WA_MODE;
    await enqueueNotification(getDb(), {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa",
      dedupeKey: MESSAGE_KEY,
    });
    const row = await findOutboxByDedupeKey(getDb(), MESSAGE_KEY);
    expect(row?.status).toBe("simulated");
    expect(row?.attempts).toBe(0);

    const sent: Array<{ phone: string; text: string }> = [];
    const result = await flushOutbox(fakeSender(sent));
    expect(result).toEqual({ sent: 0, failed: 0, pending: 0 });
    expect(sent).toHaveLength(0);
  });

  test("mode baileys: pesan masuk antrean pending dan dedupe_key tidak dobel", async () => {
    process.env.WA_MODE = "baileys";
    const db = getDb();
    await enqueueNotification(db, {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa",
      dedupeKey: MESSAGE_KEY,
    });
    await enqueueNotification(db, {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa",
      dedupeKey: MESSAGE_KEY,
    });
    const rows = await db.select().from(outbox);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("pending");
  });

  test("flush mengirim ke nomor ternormalisasi lalu menandai sent, dan dedupe tidak mereset", async () => {
    process.env.WA_MODE = "baileys";
    const db = getDb();
    await setPartnerPhone(db, "partner-pasar-segar", "081234567890");
    await enqueueNotification(db, {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa: 10 kg, Rp29000/kg.",
      dedupeKey: MESSAGE_KEY,
    });

    const sent: Array<{ phone: string; text: string }> = [];
    const now = new Date("2026-01-01T00:00:00Z");
    const result = await flushOutbox(fakeSender(sent), { now });

    expect(result).toEqual({ sent: 1, failed: 0, pending: 0 });
    expect(sent).toEqual([{ phone: "6281234567890", text: "Penawaran Avisa: 10 kg, Rp29000/kg." }]);
    const row = await findOutboxByDedupeKey(db, MESSAGE_KEY);
    expect(row?.status).toBe("sent");
    expect(row?.attempts).toBe(1);
    expect(row?.sentAt?.getTime()).toBe(now.getTime());
    expect(row?.error).toBeNull();

    // Enqueue ulang kejadian yang sama tidak boleh bikin pesan terkirim dua kali.
    await enqueueNotification(db, {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa: 10 kg, Rp29000/kg.",
      dedupeKey: MESSAGE_KEY,
    });
    const again = await findOutboxByDedupeKey(db, MESSAGE_KEY);
    expect(again?.status).toBe("sent");
    expect(again?.attempts).toBe(1);

    const secondFlush: Array<{ phone: string; text: string }> = [];
    expect(await flushOutbox(fakeSender(secondFlush))).toEqual({
      sent: 0,
      failed: 0,
      pending: 0,
    });
    expect(secondFlush).toHaveLength(0);
  });

  test("kirim gagal: attempts naik, kembali pending, lalu failed setelah 3 kali", async () => {
    process.env.WA_MODE = "baileys";
    const db = getDb();
    await setPartnerPhone(db, "partner-pasar-segar", "081234567890");
    await enqueueNotification(db, {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa",
      dedupeKey: MESSAGE_KEY,
    });

    const broken: TextSender = {
      sendText: async () => {
        throw new Error("socket tertutup");
      },
    };

    const first = await flushOutbox(broken);
    expect(first).toEqual({ sent: 0, failed: 0, pending: 1 });
    let row = await findOutboxByDedupeKey(db, MESSAGE_KEY);
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(1);
    expect(row?.error).toBe("socket tertutup");

    // Percobaan kedua: masih pending selama attempts di bawah batas.
    await flushOutbox(broken);
    row = await findOutboxByDedupeKey(db, MESSAGE_KEY);
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(2);

    // Percobaan ketiga: attempts sudah mencapai batas, baris ditandai failed.
    const third = await flushOutbox(broken);
    expect(third).toEqual({ sent: 0, failed: 1, pending: 0 });
    row = await findOutboxByDedupeKey(db, MESSAGE_KEY);
    expect(row?.status).toBe("failed");
    expect(row?.attempts).toBe(3);
  });

  test("mitra tanpa nomor langsung failed dengan pesan jelas", async () => {
    process.env.WA_MODE = "baileys";
    await setPartnerPhone(getDb(), "partner-pasar-segar", null);
    await enqueueNotification(getDb(), {
      partnerId: "partner-pasar-segar",
      text: "Penawaran Avisa",
      dedupeKey: MESSAGE_KEY,
    });

    const sent: Array<{ phone: string; text: string }> = [];
    const result = await flushOutbox(fakeSender(sent));
    expect(result).toEqual({ sent: 0, failed: 1, pending: 0 });
    expect(sent).toHaveLength(0);
    const row = await findOutboxByDedupeKey(getDb(), MESSAGE_KEY);
    expect(row?.status).toBe("failed");
    expect(row?.error).toBe("Nomor tujuan belum terdaftar.");
  });

  test("notifikasi ke pelelang dikirim ke WA_PELELANG_PHONE", async () => {
    process.env.WA_MODE = "baileys";
    process.env.WA_PELELANG_PHONE = "081299998888";
    await enqueueNotification(getDb(), {
      partnerId: PELELANG_ID,
      text: "Butuh keputusan: nego di luar batas izin.",
      dedupeKey: MESSAGE_KEY,
    });

    const sent: Array<{ phone: string; text: string }> = [];
    const result = await flushOutbox(fakeSender(sent));
    expect(result).toEqual({ sent: 1, failed: 0, pending: 0 });
    expect(sent).toEqual([
      { phone: "6281299998888", text: "Butuh keputusan: nego di luar batas izin." },
    ]);
    await closeDb();
  });
});
