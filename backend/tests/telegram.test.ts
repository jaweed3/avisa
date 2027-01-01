import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { getDb, pingDb } from "../src/db/client";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import { setPartnerPhone } from "../src/db/repo/partners";
import { getTelegramOffset, revokeTelegramAccount } from "../src/db/repo/telegram";
import { findWaAccount } from "../src/db/repo/wa";
import { inboundMessages, outbox, telegramAccounts } from "../src/db/schema";
import type { TelegramBotApi, TelegramUpdate } from "../src/infra/telegram/api";
import { telegramEnabled } from "../src/infra/telegram/config";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import type { AuthActor } from "../src/lib/auth-guard";
import { confirmBatches, planAllocation } from "../src/modules/allocation/service";
import { enqueueNotification } from "../src/modules/notifications/service";
import { listOffers } from "../src/modules/offers/service";
import { assertPartnersWaReady, unreadyPartnerIds } from "../src/modules/partners/wa-readiness";
import { handleTelegramUpdate } from "../src/modules/telegram/inbound";
import { flushTelegramOutbox } from "../src/modules/telegram/outbound";
import { createRegistrationCode } from "../src/modules/telegram/registration";
import { createPendingAction, listPendingActions } from "../src/modules/wa/pending";
import { formatTelegramText, splitTelegramText } from "../src/shared/telegram-format";
import { pollTelegramOnce, startTelegramWorker } from "../src/workers/telegram";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PARTNER = "partner-pasar-segar";
const MITRA_USER = 111001;
const MITRA_CHAT = 900111001;
const LPI_USER = 222002;
const LPI_CHAT = 900222002;
const STRANGER_USER = 333003;
const STRANGER_CHAT = 900333003;

const originalEnv = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_ENABLED: process.env.TELEGRAM_ENABLED,
  WA_MODE: process.env.WA_MODE,
  WA_PELELANG_PHONE: process.env.WA_PELELANG_PHONE,
};

function restoreEnv() {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

/** Mock Bot API: mencatat sendMessage, antrean getUpdates bisa diatur test. */
function mockApi() {
  const sent: Array<{ chatId: string; text: string }> = [];
  const updateQueue: TelegramUpdate[][] = [];
  const offsets: number[] = [];
  let sendError: Error | null = null;
  const api: TelegramBotApi = {
    getUpdates: async (offset) => {
      offsets.push(offset);
      return updateQueue.shift() ?? [];
    },
    sendMessage: async (chatId, text) => {
      if (sendError) throw sendError;
      sent.push({ chatId, text });
    },
    downloadFile: async () => ({ bytes: new Uint8Array([1, 2, 3]), filePath: "voice/file.ogg" }),
  };
  return {
    api,
    sent,
    offsets,
    queueUpdates: (updates: TelegramUpdate[]) => updateQueue.push(updates),
    failSendWith: (error: Error | null) => {
      sendError = error;
    },
  };
}

let updateSeq = 0;
function textUpdate(userId: number, chatId: number, text: string): TelegramUpdate {
  updateSeq += 1;
  return {
    update_id: updateSeq,
    message: {
      message_id: updateSeq,
      from: { id: userId, first_name: "Tester" },
      chat: { id: chatId, type: "private" },
      text,
    },
  };
}

async function registerMitra(mock: ReturnType<typeof mockApi>) {
  const created = await createRegistrationCode({ role: "mitra", partnerId: PARTNER });
  const result = await handleTelegramUpdate(
    textUpdate(MITRA_USER, MITRA_CHAT, `/daftar ${created.code}`),
    { api: mock.api },
  );
  expect(result.status).toBe("registered");
  return created;
}

async function registerPelelang(mock: ReturnType<typeof mockApi>) {
  const created = await createRegistrationCode({ role: "pelelang" });
  const result = await handleTelegramUpdate(
    textUpdate(LPI_USER, LPI_CHAT, `/daftar ${created.code}`),
    { api: mock.api },
  );
  expect(result.status).toBe("registered");
  return created;
}

describe("formatter Telegram", () => {
  test("teks polos: penanda tebal WhatsApp dan markdown dibuang", () => {
    const text = formatTelegramText("**Tongkol** 20 kg, *grade A*, ~~habis~~\n# Laporan");
    expect(text).toContain("Tongkol 20 kg, grade A, habis");
    expect(text).not.toContain("*");
    expect(text).not.toContain("~");
    expect(text).not.toContain("#");
  });

  test("pesan panjang dipecah di bawah batas Telegram", () => {
    const chunks = splitTelegramText("baris\n".repeat(1500));
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(4000);
  });
});

describe("kanal mati tanpa token", () => {
  afterEach(restoreEnv);

  test("token kosong: telegramEnabled false dan worker tidak start", () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_ENABLED;
    expect(telegramEnabled()).toBe(false);
    expect(startTelegramWorker()).toBeNull();
  });

  test("token terisi tapi TELEGRAM_ENABLED=0: tetap mati", () => {
    process.env.TELEGRAM_BOT_TOKEN = "token-test";
    process.env.TELEGRAM_ENABLED = "0";
    expect(telegramEnabled()).toBe(false);
    expect(startTelegramWorker()).toBeNull();
  });
});

describe.skipIf(!dbUp)("adapter Telegram", () => {
  beforeEach(async () => {
    process.env.TELEGRAM_BOT_TOKEN = "token-test";
    delete process.env.TELEGRAM_ENABLED;
    delete process.env.WA_MODE;
    delete process.env.WA_PELELANG_PHONE;
    await resetTestDb({ resetRate: true });
    await setPartnerPhone(getDb(), PARTNER, null);
  });

  afterEach(restoreEnv);

  test("kode benar: pemetaan tersimpan, nomor sintetis terdaftar di wa_accounts", async () => {
    const mock = mockApi();
    const created = await registerMitra(mock);
    expect(created.syntheticPhone).toBe(true);
    expect(created.phone.startsWith("999")).toBe(true);

    const [account] = await getDb().select().from(telegramAccounts);
    expect(account?.status).toBe("active");
    expect(account?.telegramUserId).toBe(String(MITRA_USER));
    expect(account?.telegramChatId).toBe(String(MITRA_CHAT));
    expect(account?.partnerId).toBe(PARTNER);
    // Kode asli tidak tersimpan, hanya hash.
    expect(account?.registrationCodeHash).not.toContain(created.code);

    const waAccount = await findWaAccount(getDb(), created.phone);
    expect(waAccount?.status).toBe("verified");
    expect(waAccount?.role).toBe("mitra");
    expect(waAccount?.partnerId).toBe(PARTNER);
    expect(mock.sent[0]?.chatId).toBe(String(MITRA_CHAT));
    expect(mock.sent[0]?.text).toContain("terdaftar sebagai mitra");
  });

  test("kode salah dan kedaluwarsa ditolak, tidak menyentuh domain", async () => {
    const mock = mockApi();
    const wrong = await handleTelegramUpdate(
      textUpdate(STRANGER_USER, STRANGER_CHAT, "/daftar SALAHKODE"),
      { api: mock.api },
    );
    expect(wrong).toEqual({ status: "rejected", reason: "REGISTER_CODE_INVALID" });

    const expired = await createRegistrationCode({
      role: "mitra",
      partnerId: PARTNER,
      ttlMinutes: -1,
    });
    const late = await handleTelegramUpdate(
      textUpdate(STRANGER_USER, STRANGER_CHAT, `/daftar ${expired.code}`),
      { api: mock.api },
    );
    expect(late).toEqual({ status: "rejected", reason: "REGISTER_CODE_EXPIRED" });

    const accounts = await getDb().select().from(telegramAccounts);
    expect(accounts.every((row) => row.status !== "active")).toBe(true);
    expect(await getDb().select().from(inboundMessages)).toHaveLength(0);
    expect(await getDb().select().from(outbox)).toHaveLength(0);
  });

  test("kode sekali pakai: orang lain tidak bisa memakai ulang", async () => {
    const mock = mockApi();
    const created = await registerMitra(mock);
    const reuse = await handleTelegramUpdate(
      textUpdate(STRANGER_USER, STRANGER_CHAT, `/daftar ${created.code}`),
      { api: mock.api },
    );
    expect(reuse).toEqual({ status: "rejected", reason: "REGISTER_CODE_USED" });
  });

  test("sesudah dicabut, orang yang sama bisa daftar ulang dengan kode baru", async () => {
    const mock = mockApi();
    await registerMitra(mock);
    const [account] = await getDb().select().from(telegramAccounts);
    await revokeTelegramAccount(getDb(), account!.id);

    const rejected = await handleTelegramUpdate(textUpdate(MITRA_USER, MITRA_CHAT, "bantuan"), {
      api: mock.api,
    });
    expect(rejected).toEqual({ status: "rejected", reason: "NOT_REGISTERED" });

    const created = await createRegistrationCode({ role: "mitra", partnerId: PARTNER });
    const again = await handleTelegramUpdate(
      textUpdate(MITRA_USER, MITRA_CHAT, `/daftar ${created.code}`),
      { api: mock.api },
    );
    expect(again.status).toBe("registered");
    const rows = await getDb().select().from(telegramAccounts);
    expect(rows.filter((row) => row.status === "active")).toHaveLength(1);
  });

  test("pengguna asing tanpa kode hanya menerima instruksi daftar", async () => {
    const mock = mockApi();
    const result = await handleTelegramUpdate(
      textUpdate(STRANGER_USER, STRANGER_CHAT, "tongkol 20 kilo grade A"),
      { api: mock.api },
    );
    expect(result).toEqual({ status: "rejected", reason: "NOT_REGISTERED" });
    expect(mock.sent).toHaveLength(1);
    expect(mock.sent[0]?.text).toContain("/daftar KODE");
    expect(await getDb().select().from(inboundMessages)).toHaveLength(0);
    expect(await getDb().select().from(outbox)).toHaveLength(0);
  });

  test("pesan mitra terdaftar masuk pipeline, balasan dan onboarding keluar channel telegram", async () => {
    const mock = mockApi();
    await registerMitra(mock);
    mock.sent.length = 0;

    const result = await handleTelegramUpdate(textUpdate(MITRA_USER, MITRA_CHAT, "bantuan"), {
      api: mock.api,
    });
    expect(result.status).toBe("handled");

    const rows = await getDb().select().from(outbox);
    expect(rows.length).toBeGreaterThanOrEqual(2); // onboarding + balasan bantuan
    for (const row of rows) {
      expect(row.channel).toBe("telegram");
      expect(row.targetChatId).toBe(String(MITRA_CHAT));
      expect(row.status).toBe("pending");
      expect(row.text).not.toContain("*");
    }
    expect(rows.some((row) => row.text.includes("lewat Telegram ini"))).toBe(true);

    // Onboarding sekali per aktor Telegram: pesan kedua tidak mengulang intro.
    await handleTelegramUpdate(textUpdate(MITRA_USER, MITRA_CHAT, "bantuan"), {
      api: mock.api,
    });
    const after = await getDb().select().from(outbox);
    expect(after.filter((row) => row.dedupeKey.startsWith("onboarding:"))).toHaveLength(1);

    // Flush mock: semua terkirim ke chat mitra dan ditandai sent.
    const flushed = await flushTelegramOutbox(mock.api);
    expect(flushed.failed).toBe(0);
    expect(flushed.sent).toBe(after.length);
    expect(mock.sent.every((row) => row.chatId === String(MITRA_CHAT))).toBe(true);
    const sentRows = await getDb().select().from(outbox);
    expect(sentRows.every((row) => row.status === "sent")).toBe(true);
  });

  test("routing proaktif: mitra tanpa WA ke Telegram, mitra ber-WA tetap WhatsApp, tidak dobel", async () => {
    const mock = mockApi();
    await registerMitra(mock);

    await enqueueNotification(getDb(), {
      partnerId: PARTNER,
      text: "Penawaran **tongkol** untuk Bapak/Ibu.",
      dedupeKey: "test:proaktif:telegram",
    });
    const telegramRow = await findOutboxByDedupeKey(getDb(), "test:proaktif:telegram");
    expect(telegramRow?.channel).toBe("telegram");
    expect(telegramRow?.text).not.toContain("*");

    await setPartnerPhone(getDb(), PARTNER, "6281234567890");
    await enqueueNotification(getDb(), {
      partnerId: PARTNER,
      text: "Penawaran berikutnya.",
      dedupeKey: "test:proaktif:whatsapp",
    });
    const waRow = await findOutboxByDedupeKey(getDb(), "test:proaktif:whatsapp");
    expect(waRow?.channel).toBe("whatsapp");
    expect(waRow?.targetChatId).toBeNull();

    // Balasan atas pesan Telegram tetap ke Telegram walau mitra punya WhatsApp.
    const reply = await handleTelegramUpdate(textUpdate(MITRA_USER, MITRA_CHAT, "bantuan"), {
      api: mock.api,
    });
    expect(reply.status).toBe("handled");
    const rows = await getDb().select().from(outbox);
    const replies = rows.filter((row) => row.dedupeKey.startsWith("reply:"));
    expect(replies.length).toBeGreaterThan(0);
    expect(replies.every((row) => row.channel === "telegram")).toBe(true);
  });

  test("routing pelelang: tanpa WA_PELELANG_PHONE proaktif ke Telegram, dengan nomor tetap WhatsApp", async () => {
    const mock = mockApi();
    await registerPelelang(mock);

    await enqueueNotification(getDb(), {
      partnerId: PELELANG_ID,
      text: "Ada keputusan menunggu.",
      dedupeKey: "test:pelelang:telegram",
    });
    expect((await findOutboxByDedupeKey(getDb(), "test:pelelang:telegram"))?.channel).toBe(
      "telegram",
    );

    process.env.WA_PELELANG_PHONE = "6281299998888";
    await enqueueNotification(getDb(), {
      partnerId: PELELANG_ID,
      text: "Keputusan berikutnya.",
      dedupeKey: "test:pelelang:whatsapp",
    });
    expect((await findOutboxByDedupeKey(getDb(), "test:pelelang:whatsapp"))?.channel).toBe(
      "whatsapp",
    );
  });

  test("pending YA dari Telegram LPI mengeksekusi approval", async () => {
    const mock = mockApi();
    const created = await registerPelelang(mock);
    const waAccount = await findWaAccount(getDb(), created.phone);
    const pelelang: AuthActor = {
      userId: waAccount?.userId ?? "wa-pelelang",
      email: "",
      name: "Pelelang TPI",
      role: "pelelang",
      partnerId: null,
    };
    const batches = await confirmBatches([
      { species: "tongkol", kg: 120, grade: "A", ice: "aman" },
    ]);
    const plan = await planAllocation(batches.map((batch) => batch.id));
    await createPendingAction(pelelang, {
      kind: "allocation.approve",
      payload: { allocation_id: plan.id },
    });
    const offersBefore = (await listOffers()).length;

    const result = await handleTelegramUpdate(textUpdate(LPI_USER, LPI_CHAT, "YA"), {
      api: mock.api,
    });
    expect(result.status).toBe("handled");
    expect((await listOffers()).length).toBeGreaterThan(offersBefore);
    expect(await listPendingActions(pelelang.userId)).toHaveLength(0);

    const rows = await getDb().select().from(outbox);
    const reply = rows.find((row) => row.dedupeKey.startsWith("reply:"));
    expect(reply?.channel).toBe("telegram");
    expect(reply?.targetChatId).toBe(String(LPI_CHAT));
  });

  test("mitra Telegram-only siap menerima penawaran di mode baileys", async () => {
    process.env.WA_MODE = "baileys";
    // Tanpa Telegram dan tanpa nomor WhatsApp: belum siap.
    expect((await unreadyPartnerIds(getDb())).has(PARTNER)).toBe(true);
    await expect(assertPartnersWaReady(getDb(), [PARTNER])).rejects.toThrow(
      "nomor WhatsApp mitra belum siap",
    );

    const mock = mockApi();
    await registerMitra(mock);
    expect((await unreadyPartnerIds(getDb())).has(PARTNER)).toBe(false);
    await assertPartnersWaReady(getDb(), [PARTNER]);
  });

  test("outbox telegram gagal tercatat dan berhenti setelah batas percobaan", async () => {
    const mock = mockApi();
    await registerMitra(mock);
    await enqueueNotification(getDb(), {
      partnerId: PARTNER,
      text: "Penawaran tongkol.",
      dedupeKey: "test:telegram:gagal",
    });

    mock.failSendWith(new Error("Telegram sendMessage gagal (403): bot was blocked"));
    const first = await flushTelegramOutbox(mock.api);
    expect(first).toEqual({ sent: 0, failed: 0, pending: 1 });
    let row = await findOutboxByDedupeKey(getDb(), "test:telegram:gagal");
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(1);
    expect(row?.error).toContain("bot was blocked");

    await flushTelegramOutbox(mock.api);
    const third = await flushTelegramOutbox(mock.api);
    expect(third.failed).toBe(1);
    row = await findOutboxByDedupeKey(getDb(), "test:telegram:gagal");
    expect(row?.status).toBe("failed");
    expect(row?.attempts).toBe(3);
  });

  test("dedupe update berulang dan offset persisten", async () => {
    const mock = mockApi();
    await registerMitra(mock);
    const update = textUpdate(MITRA_USER, MITRA_CHAT, "bantuan");

    mock.queueUpdates([update]);
    const first = await pollTelegramOnce(mock.api);
    expect(first.processed).toBe(1);
    expect(await getTelegramOffset(getDb())).toBe(update.update_id + 1);

    // Update yang sama terkirim ulang (mis. proses mati sebelum offset
    // tersimpan): pipeline mengenalinya sebagai duplikat, balasan tidak dobel.
    const again = await handleTelegramUpdate(update, { api: mock.api });
    expect(again.status).toBe("duplicate");
    const rows = await getDb().select().from(outbox);
    expect(rows.filter((row) => row.dedupeKey.startsWith("reply:"))).toHaveLength(1);

    mock.queueUpdates([]);
    await pollTelegramOnce(mock.api);
    expect(mock.offsets[mock.offsets.length - 1]).toBe(update.update_id + 1);
  });

  test("voice note Telegram masuk jalur STT yang sama; format asing dibalas jujur", async () => {
    const mock = mockApi();
    await registerMitra(mock);

    const voiceUpdate: TelegramUpdate = {
      update_id: 900001,
      message: {
        message_id: 900001,
        from: { id: MITRA_USER, first_name: "Tester" },
        chat: { id: MITRA_CHAT, type: "private" },
        voice: { file_id: "voice-1", mime_type: "audio/ogg", file_size: 1234 },
      },
    };
    const result = await handleTelegramUpdate(voiceUpdate, {
      api: mock.api,
      transcribe: async () => "bantuan",
    });
    expect(result.status).toBe("handled");
    const [inbound] = await getDb()
      .select()
      .from(inboundMessages)
      .where(eq(inboundMessages.waMessageId, `tg:${MITRA_CHAT}:900001`));
    expect(inbound?.text).toBe("bantuan");

    mock.sent.length = 0;
    const foreignUpdate: TelegramUpdate = {
      update_id: 900002,
      message: {
        message_id: 900002,
        from: { id: MITRA_USER, first_name: "Tester" },
        chat: { id: MITRA_CHAT, type: "private" },
        audio: { file_id: "audio-1", mime_type: "audio/amr", file_size: 1234 },
      },
    };
    const foreign = await handleTelegramUpdate(foreignUpdate, { api: mock.api });
    expect(foreign).toEqual({ status: "ignored", reason: "VOICE_FORMAT_UNSUPPORTED" });
    expect(mock.sent[0]?.text).toContain("belum bisa saya dengarkan");
  });
});
