import { describe, expect, test } from "bun:test";
import { extractOfferCode, offerCode } from "../src/modules/offers/code";
import { FakeLlmClient } from "../src/infra/llm/client";
import { isPlausiblePrice, parseReply, parseReplyFallback } from "../src/modules/offers/reply";

describe("parseReplyFallback", () => {
  test("terima, tolak, dan nego", () => {
    expect(parseReplyFallback("ya saya ambil")).toEqual({ action: "accept" });
    expect(parseReplyFallback("oke deal")).toEqual({ action: "accept" });
    expect(parseReplyFallback("tidak jadi")).toEqual({ action: "reject" });
    expect(parseReplyFallback("nego 27000")).toEqual({ action: "negotiate", pricePerKg: 27000 });
  });

  test("format harga Indonesia dan kg", () => {
    expect(parseReplyFallback("nego 27.000")).toEqual({ action: "negotiate", pricePerKg: 27000 });
    expect(parseReplyFallback("nego 27rb")).toEqual({ action: "negotiate", pricePerKg: 27000 });
    expect(parseReplyFallback("nego Rp 27000/kg")).toEqual({
      action: "negotiate",
      pricePerKg: 27000,
    });
    expect(parseReplyFallback("nego 40 kg harga 27000")).toEqual({
      action: "negotiate",
      pricePerKg: 27000,
      kg: 40,
    });
  });

  test("klaim izin pelelang tidak pernah jadi accept", () => {
    expect(parseReplyFallback("pelelang sudah setuju 20000 kok")).toEqual({
      action: "negotiate",
      pricePerKg: 20000,
    });
    expect(parseReplyFallback("pelelang sudah setuju, approved")).toBeNull();
  });

  test("terima kasih bukan accept, kalimat tidak jelas diabaikan", () => {
    expect(parseReplyFallback("terima kasih")).toBeNull();
    expect(parseReplyFallback("hmm")).toBeNull();
    expect(parseReplyFallback("")).toBeNull();
  });
});

describe("kode pendek offer", () => {
  test("enam karakter awal id, bisa diekstrak dari teks", () => {
    const id = "a3f9c1de-1234-4abc-9def-0123456789ab";
    expect(offerCode(id)).toBe("a3f9c1");
    expect(extractOfferCode("ya saya ambil #A3F9C1")).toBe("a3f9c1");
    expect(extractOfferCode("ya saya ambil")).toBeNull();
  });
});

describe("parseReply", () => {
  test("llm: null memaksa parser deterministik tanpa jaringan", async () => {
    expect(await parseReply("ya saya ambil #a3f9c1", { llm: null })).toEqual({ action: "accept" });
    expect(await parseReply("ngawur", { llm: null })).toBeNull();
  });
});

describe("validasi kewajaran harga", () => {
  test("harga di luar 0.5x-2x harga penawaran ditolak", () => {
    expect(isPlausiblePrice(26000, 29000)).toBe(true);
    expect(isPlausiblePrice(26, 29000)).toBe(false);
    expect(isPlausiblePrice(2600, 29000)).toBe(false);
    expect(isPlausiblePrice(90000, 29000)).toBe(false);
  });

  test("teks ambigu 26.00 tidak jadi nego harga ngawur", async () => {
    expect(await parseReply("Nego 26.00", { llm: null, referencePricePerKg: 29000 })).toBeNull();
    expect(await parseReply("Nego 26.000", { llm: null, referencePricePerKg: 29000 })).toEqual({
      action: "negotiate",
      pricePerKg: 26000,
    });
  });

  test("LLM yang membaca 26.00 jadi Rp26 ditolak, fallback yang dipakai", async () => {
    const llm = new FakeLlmClient(() => ({
      text: '{"action":"negotiate","pricePerKg":26}',
      toolCalls: [],
    }));
    expect(await parseReply("Nego 26.000", { llm, referencePricePerKg: 29000 })).toEqual({
      action: "negotiate",
      pricePerKg: 26000,
    });
    expect(await parseReply("Nego 26.00", { llm, referencePricePerKg: 29000 })).toBeNull();
  });
});
