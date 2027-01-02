import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { setPartnerPhone } from "../src/db/repo/partners";
import { inboundMessages, outbox } from "../src/db/schema";
import { downloadWahaMedia } from "../src/infra/whatsapp/waha/media";
import { parseWahaWebhookPayload } from "../src/infra/whatsapp/waha/message";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";
import {
  PHOTO_DAILY_LIMIT_REPLY,
  PHOTO_DISABLED_REPLY,
  PHOTO_EMPTY_REPLY,
  PHOTO_FAILED_REPLY,
  PHOTO_RATE_LIMITED_REPLY,
  PHOTO_ROLE_REPLY,
  PHOTO_TOO_LONG_REPLY,
} from "../src/modules/wa/messages";
import { addPelelangPhone } from "../src/modules/wa/pelelang-phones";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PELELANG = "6281200001111";
const MITRA = "6285143396221";
const PARTNER = "partner-resto-bahari";

const JPEG_BASE64 = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");

const originalDailyMax = process.env.WA_IMAGE_DAILY_MAX;
const originalEnabled = process.env.WA_IMAGE_ENABLED;

function image(mimeType = "image/jpeg") {
  return { base64: JPEG_BASE64, mimeType };
}

function runner(calls: string[]) {
  return async (_actor: unknown, input: { goal: string }) => {
    calls.push(input.goal);
    return { text: "Siap Pak/Bu.", source: "llm", run_id: "r1" };
  };
}

async function reset() {
  await resetTestDb({ resetRate: true, reseedPartners: true });
  await addPelelangPhone(PELELANG);
  await setPartnerPhone(getDb(), PARTNER, MITRA);
}

async function outboxTexts(): Promise<string[]> {
  const rows = await getDb().select().from(outbox);
  return rows.map((row) => row.text);
}

async function inboundByWaId(waMessageId: string) {
  const [row] = await getDb()
    .select()
    .from(inboundMessages)
    .where(eq(inboundMessages.waMessageId, waMessageId));
  return row ?? null;
}

afterEach(() => {
  if (originalDailyMax === undefined) delete process.env.WA_IMAGE_DAILY_MAX;
  else process.env.WA_IMAGE_DAILY_MAX = originalDailyMax;
  if (originalEnabled === undefined) delete process.env.WA_IMAGE_ENABLED;
  else process.env.WA_IMAGE_ENABLED = originalEnabled;
});

describe.skipIf(!dbUp)("foto nota via WhatsApp", () => {
  beforeEach(reset);

  test("foto dari nomor pelelang di-OCR lalu teksnya masuk jalur agent", async () => {
    const goals: string[] = [];
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-1", fromPhone: PELELANG, text: "", image: image() },
      {
        readImage: async () => "Tongkol grade A 120 kg\nCakalang grade B 45 kg",
        agentRunner: runner(goals),
      },
    );
    expect(result.status).toBe("handled");
    expect(goals).toHaveLength(1);
    expect(goals[0]).toContain("Tongkol grade A 120 kg");
    expect(await outboxTexts()).toContain("Siap Pak/Bu.");
    const inbound = await inboundByWaId("foto-1");
    expect(inbound?.text).toContain("Cakalang grade B 45 kg");
  });

  test("foto dari nomor mitra ditolak tanpa memanggil OCR", async () => {
    let ocrCalls = 0;
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-2", fromPhone: MITRA, text: "", image: image() },
      {
        readImage: async () => {
          ocrCalls += 1;
          return "tidak boleh terbaca";
        },
      },
    );
    expect(result.status).toBe("ignored");
    expect(ocrCalls).toBe(0);
    expect(await outboxTexts()).toContain(PHOTO_ROLE_REPLY);
  });

  test("OCR kosong dibalas jujur dan pesan ditandai ignored", async () => {
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-3", fromPhone: PELELANG, text: "", image: image() },
      { readImage: async () => "   " },
    );
    expect(result.status).toBe("ignored");
    expect(await outboxTexts()).toContain(PHOTO_EMPTY_REPLY);
  });

  test("teks nota terlalu panjang ditolak sebelum masuk agent", async () => {
    const goals: string[] = [];
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-4", fromPhone: PELELANG, text: "", image: image() },
      { readImage: async () => "x".repeat(2500), agentRunner: runner(goals) },
    );
    expect(result.status).toBe("ignored");
    expect(goals).toHaveLength(0);
    expect(await outboxTexts()).toContain(PHOTO_TOO_LONG_REPLY);
  });

  test("kegagalan OCR dibalas jujur tanpa membocorkan detail internal", async () => {
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-5", fromPhone: PELELANG, text: "", image: image() },
      {
        readImage: async () => {
          throw new Error("connect ECONNREFUSED 172.25.0.1:8090");
        },
      },
    );
    expect(result.status).toBe("failed");
    const texts = await outboxTexts();
    expect(texts).toContain(PHOTO_FAILED_REPLY);
    expect(texts.some((t) => t.includes("ECONNREFUSED"))).toBe(false);
    const inbound = await inboundByWaId("foto-5");
    expect(inbound?.status).toBe("failed");
    expect(inbound?.error).toContain("ECONNREFUSED");
  });

  test("rate limit per menit: foto ke-6 ditolak dan OCR tidak dipanggil lagi", async () => {
    let ocrCalls = 0;
    const goals: string[] = [];
    const deps = {
      readImage: async () => {
        ocrCalls += 1;
        return "Tongkol 20 kg grade A";
      },
      agentRunner: runner(goals),
    };
    for (let i = 1; i <= 5; i++) {
      const res = await handleWhatsAppMessage(
        { waMessageId: `foto-rl-${i}`, fromPhone: PELELANG, text: "", image: image() },
        deps,
      );
      expect(res.status).toBe("handled");
    }
    const sixth = await handleWhatsAppMessage(
      { waMessageId: "foto-rl-6", fromPhone: PELELANG, text: "", image: image() },
      deps,
    );
    expect(sixth.status).toBe("ignored");
    expect(ocrCalls).toBe(5);
    expect(goals).toHaveLength(5);
    expect(await outboxTexts()).toContain(PHOTO_RATE_LIMITED_REPLY);
  });

  test("kuota harian per nomor: foto melebihi batas ditolak", async () => {
    process.env.WA_IMAGE_DAILY_MAX = "2";
    let ocrCalls = 0;
    const deps = {
      readImage: async () => {
        ocrCalls += 1;
        return "Tongkol 20 kg grade A";
      },
      agentRunner: runner([]),
    };
    for (let i = 1; i <= 2; i++) {
      const res = await handleWhatsAppMessage(
        { waMessageId: `foto-daily-${i}`, fromPhone: PELELANG, text: "", image: image() },
        deps,
      );
      expect(res.status).toBe("handled");
    }
    const third = await handleWhatsAppMessage(
      { waMessageId: "foto-daily-3", fromPhone: PELELANG, text: "", image: image() },
      deps,
    );
    expect(third.status).toBe("ignored");
    expect(ocrCalls).toBe(2);
    expect(await outboxTexts()).toContain(PHOTO_DAILY_LIMIT_REPLY);
  });

  test("kill switch WA_IMAGE_ENABLED=0 mematikan foto tanpa memanggil OCR", async () => {
    process.env.WA_IMAGE_ENABLED = "0";
    let ocrCalls = 0;
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-off-1", fromPhone: PELELANG, text: "", image: image() },
      {
        readImage: async () => {
          ocrCalls += 1;
          return "Tongkol 20 kg";
        },
      },
    );
    expect(result.status).toBe("ignored");
    expect(ocrCalls).toBe(0);
    expect(await outboxTexts()).toContain(PHOTO_DISABLED_REPLY);
  });

  test("format gambar tak didukung ditolak sebelum OCR", async () => {
    let ocrCalls = 0;
    const result = await handleWhatsAppMessage(
      { waMessageId: "foto-gif-1", fromPhone: PELELANG, text: "", image: image("image/gif") },
      {
        readImage: async () => {
          ocrCalls += 1;
          return "Tongkol 20 kg";
        },
      },
    );
    expect(result.status).toBe("ignored");
    expect(ocrCalls).toBe(0);
  });
});

describe("media gambar di webhook WAHA", () => {
  test("foto nota (image/jpeg) diteruskan sebagai media, GIF tetap ditolak", async () => {
    const base = {
      event: "message",
      session: "default",
      payload: {
        id: "foto-waha-1",
        from: "6281234567890@c.us",
        fromMe: false,
        body: "",
        hasMedia: true,
        media: {
          url: "http://localhost:3000/api/files/default/nota.jpg",
          mimetype: "image/jpeg",
        },
      },
    };
    const parsed = await parseWahaWebhookPayload(base);
    expect(parsed).toMatchObject({
      kind: "message",
      media: { url: "http://localhost:3000/api/files/default/nota.jpg", mimeType: "image/jpeg" },
    });

    const gif = await parseWahaWebhookPayload({
      ...base,
      payload: {
        ...base.payload,
        id: "foto-waha-2",
        media: { ...base.payload.media, mimetype: "image/gif" },
      },
    });
    expect(gif.kind).toBe("ignored");
  });

  test("unduhan gambar melebihi batas ukuran ditolak", async () => {
    const fetchStub = (async () =>
      new Response(new Uint8Array(2048), {
        status: 200,
        headers: { "content-type": "image/jpeg", "content-length": "2048" },
      })) as unknown as typeof fetch;
    await expect(
      downloadWahaMedia(
        "http://localhost:3008/api/files/default/nota.jpg",
        "image/jpeg",
        fetchStub,
        { maxBytes: 1024, label: "gambar" },
      ),
    ).rejects.toThrow(/gambar.*melebihi batas/);
  });
});
