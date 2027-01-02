import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { verifyWahaHmac } from "../src/infra/whatsapp/waha/config";
import { resolveSafeWahaMediaUrl } from "../src/infra/whatsapp/waha/media";
import {
  clearLidCache,
  parseWahaWebhookPayload,
  phoneFromJid,
} from "../src/infra/whatsapp/waha/message";
import { createWahaSender } from "../src/infra/whatsapp/waha/sender";

const originalWaMode = process.env.WA_MODE;
const originalWahaBase = process.env.WAHA_BASE_URL;
const originalWahaKey = process.env.WAHA_API_KEY;
const originalWahaSecret = process.env.WAHA_WEBHOOK_SECRET;
const originalWahaSession = process.env.WAHA_SESSION;

afterEach(() => {
  clearLidCache();
  if (originalWaMode === undefined) delete process.env.WA_MODE;
  else process.env.WA_MODE = originalWaMode;
  if (originalWahaBase === undefined) delete process.env.WAHA_BASE_URL;
  else process.env.WAHA_BASE_URL = originalWahaBase;
  if (originalWahaKey === undefined) delete process.env.WAHA_API_KEY;
  else process.env.WAHA_API_KEY = originalWahaKey;
  if (originalWahaSecret === undefined) delete process.env.WAHA_WEBHOOK_SECRET;
  else process.env.WAHA_WEBHOOK_SECRET = originalWahaSecret;
  if (originalWahaSession === undefined) delete process.env.WAHA_SESSION;
  else process.env.WAHA_SESSION = originalWahaSession;
});

describe("phoneFromJid", () => {
  test("ambil nomor dari JID telepon dan buang suffix device", () => {
    expect(phoneFromJid("6281234567890@s.whatsapp.net")).toBe("6281234567890");
    expect(phoneFromJid("6281234567890:12@s.whatsapp.net")).toBe("6281234567890");
    expect(phoneFromJid("6281234567890@c.us")).toBe("6281234567890");
  });

  test("tolak JID non-nomor: grup, lid, broadcast, newsletter, kosong", () => {
    expect(phoneFromJid("120363000000000000@g.us")).toBeNull();
    expect(phoneFromJid("123456789012345@lid")).toBeNull();
    expect(phoneFromJid("status@broadcast")).toBeNull();
    expect(phoneFromJid("1234@newsletter")).toBeNull();
    expect(phoneFromJid("")).toBeNull();
    expect(phoneFromJid("tanpa-domain")).toBeNull();
  });
});

describe("parseWahaWebhookPayload (GOWS)", () => {
  test("memparse pesan teks biasa dan audio", async () => {
    const textMsg = await parseWahaWebhookPayload({
      event: "message",
      session: "default",
      payload: {
        id: "msg-1",
        from: "6281234567890@c.us",
        fromMe: false,
        body: "ya saya ambil",
      },
    });
    expect(textMsg).toEqual({
      kind: "message",
      waMessageId: "msg-1",
      fromPhone: "6281234567890",
      text: "ya saya ambil",
    });

    const audioMsg = await parseWahaWebhookPayload({
      event: "message",
      session: "default",
      payload: {
        id: "msg-2",
        from: "6281234567890@c.us",
        fromMe: false,
        body: "",
        hasMedia: true,
        media: {
          url: "http://localhost:3000/api/files/default/voice.ogg",
          mimetype: "audio/ogg; codecs=opus",
        },
      },
    });
    expect(audioMsg.kind).toBe("message");
    if (audioMsg.kind === "message") {
      expect(audioMsg.media?.mimeType).toBe("audio/ogg; codecs=opus");
    }
  });

  test("mengabaikan fromMe, grup, broadcast, dan event selain message", async () => {
    expect((await parseWahaWebhookPayload({ event: "session.status" })).kind).toBe("ignored");
    expect(
      (
        await parseWahaWebhookPayload({
          event: "message",
          payload: { id: "m1", from: "628123@c.us", fromMe: true, body: "halo" },
        })
      ).kind,
    ).toBe("ignored");
    expect(
      (
        await parseWahaWebhookPayload({
          event: "message",
          payload: { id: "m2", from: "12036300000@g.us", fromMe: false, body: "halo" },
        })
      ).kind,
    ).toBe("ignored");
    expect(
      (
        await parseWahaWebhookPayload({
          event: "message",
          payload: { id: "m3", from: "status@broadcast", fromMe: false, body: "halo" },
        })
      ).kind,
    ).toBe("ignored");
  });

  test("resolusi @lid GOWS lewat SenderAlt lalu fallback API lids dengan cache", async () => {
    const viaAlt = await parseWahaWebhookPayload({
      event: "message",
      payload: {
        id: "lid-1",
        from: "111222333444@lid",
        fromMe: false,
        body: "cek stok",
        _data: { Info: { SenderAlt: "628111222333@s.whatsapp.net" } },
      },
    });
    expect(viaAlt).toEqual({
      kind: "message",
      waMessageId: "lid-1",
      fromPhone: "628111222333",
      text: "cek stok",
    });

    process.env.WAHA_BASE_URL = "http://waha.test:3000";
    process.env.WAHA_SESSION = "default";
    process.env.WAHA_API_KEY = "k".repeat(32);
    let calls = 0;
    const mockFetch = (async (input: string | URL | Request) => {
      calls++;
      expect(String(input)).toContain("/api/default/lids/999888777%40lid");
      return new Response(JSON.stringify({ pn: "628999888777@c.us" }), { status: 200 });
    }) as unknown as typeof fetch;

    const first = await parseWahaWebhookPayload(
      {
        event: "message",
        payload: { id: "lid-2", from: "999888777@lid", fromMe: false, body: "halo" },
      },
      { fetchFn: mockFetch },
    );
    const second = await parseWahaWebhookPayload(
      {
        event: "message",
        payload: { id: "lid-3", from: "999888777@lid", fromMe: false, body: "lagi" },
      },
      { fetchFn: mockFetch },
    );
    expect(first.kind === "message" && first.fromPhone).toBe("628999888777");
    expect(second.kind === "message" && second.fromPhone).toBe("628999888777");
    expect(calls).toBe(1);
  });
});

describe("keamanan WAHA (HMAC, anti-SSRF media, sender)", () => {
  test("verifyWahaHmac memakai HMAC-SHA512 dan menolak signature salah", () => {
    const secret = "s".repeat(40);
    const raw = JSON.stringify({ event: "message", payload: { id: "x" } });
    const sig = createHmac("sha512", secret).update(raw).digest("hex");
    expect(verifyWahaHmac(raw, sig, secret)).toBe(true);
    expect(verifyWahaHmac(raw, sig.toUpperCase(), secret)).toBe(true);
    expect(verifyWahaHmac(raw, "deadbeef", secret)).toBe(false);
    expect(verifyWahaHmac(`${raw} `, sig, secret)).toBe(false);
  });

  test("resolveSafeWahaMediaUrl me-rewrite origin dan menolak path selain /api/files/", () => {
    process.env.WAHA_BASE_URL = "http://waha:3000";
    expect(resolveSafeWahaMediaUrl("http://localhost:3008/api/files/default/a.ogg")).toBe(
      "http://waha:3000/api/files/default/a.ogg",
    );
    expect(() => resolveSafeWahaMediaUrl("http://evil.example/api/sessions")).toThrow(
      /\/api\/files\//,
    );
    expect(() => resolveSafeWahaMediaUrl("http://169.254.169.254/latest/meta-data")).toThrow(
      /\/api\/files\//,
    );
  });

  test("createWahaSender mengirim POST /api/sendText dengan X-Api-Key dan @c.us", async () => {
    process.env.WAHA_BASE_URL = "http://waha:3000";
    process.env.WAHA_SESSION = "default";
    process.env.WAHA_API_KEY = "api-key-test";
    let capturedUrl = "";
    let capturedKey = "";
    let capturedBody = "";
    const sender = createWahaSender({
      delayMs: 0,
      fetchFn: (async (input: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(input);
        const headers = new Headers(init?.headers);
        capturedKey = headers.get("x-api-key") ?? "";
        capturedBody = String(init?.body ?? "");
        return new Response("{}", { status: 201 });
      }) as unknown as typeof fetch,
    });
    await sender.sendText("0812-3456-7890", "Halo mitra");
    expect(capturedUrl).toBe("http://waha:3000/api/sendText");
    expect(capturedKey).toBe("api-key-test");
    expect(JSON.parse(capturedBody)).toEqual({
      session: "default",
      chatId: "6281234567890@c.us",
      text: "Halo mitra",
    });
  });

  test("POST /api/wa/webhook menolak HMAC salah (401) dan menerima HMAC sah", async () => {
    const secret = "w".repeat(36);
    process.env.WAHA_WEBHOOK_SECRET = secret;
    process.env.WA_MODE = "simulated";
    const app = createApp();
    const raw = JSON.stringify({ event: "session.status", payload: {} });
    const sig = createHmac("sha512", secret).update(raw).digest("hex");

    const bad = await app.handle(
      new Request("http://localhost/api/wa/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-hmac": "salah" },
        body: raw,
      }),
    );
    expect(bad.status).toBe(401);

    const good = await app.handle(
      new Request("http://localhost/api/wa/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-webhook-hmac": sig },
        body: raw,
      }),
    );
    expect(good.status).toBe(200);
  });
});
