import { describe, expect, test } from "bun:test";
import { extractText, phoneFromJid } from "../src/infra/whatsapp/baileys/message";

describe("phoneFromJid", () => {
  test("ambil nomor dari JID telepon dan buang suffix device", () => {
    expect(phoneFromJid("6281234567890@s.whatsapp.net")).toBe("6281234567890");
    expect(phoneFromJid("6281234567890:12@s.whatsapp.net")).toBe("6281234567890");
    expect(phoneFromJid("6281234567890@c.us")).toBe("6281234567890");
  });

  test("tolak JID non-nomor: grup, lid, broadcast, kosong", () => {
    expect(phoneFromJid("120363000000000000@g.us")).toBeNull();
    expect(phoneFromJid("123456789012345@lid")).toBeNull();
    expect(phoneFromJid("status@broadcast")).toBeNull();
    expect(phoneFromJid("")).toBeNull();
    expect(phoneFromJid("tanpa-domain")).toBeNull();
  });
});

describe("extractText", () => {
  test("teks biasa dan balasan ber-quote", () => {
    expect(extractText({ conversation: "ya saya ambil" })).toBe("ya saya ambil");
    expect(extractText({ extendedTextMessage: { text: "nego 27000" } })).toBe("nego 27000");
  });

  test("pesan tanpa teks dianggap kosong", () => {
    expect(extractText({ imageMessage: { caption: "abaikan" } })).toBe("");
    expect(extractText(null)).toBe("");
    expect(extractText(undefined)).toBe("");
    expect(extractText({ extendedTextMessage: {} })).toBe("");
  });
});
