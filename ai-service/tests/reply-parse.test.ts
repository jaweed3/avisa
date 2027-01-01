import { describe, expect, test } from "bun:test";
import { extractOfferCode, offerCode } from "../src/reply/code";
import { FakeLlmClient } from "../src/llm/client";
import { isPlausiblePrice, parseReply, parseReplyFallback } from "../src/reply/parse";

describe("parseReplyFallback", () => {
  test("terima, tolak, dan nego", () => {
    expect(parseReplyFallback("ya saya ambil")).toEqual({ action: "accept" });
    expect(parseReplyFallback("oke deal")).toEqual({ action: "accept" });
    expect(parseReplyFallback("tidak jadi")).toEqual({ action: "reject" });
    expect(
      parseReplyFallback("makasih mas, btw harga paling rendahnya berapa sih sebenernya?", 30000),
    ).toBeNull();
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

  test("typo 26.00 dibaca 26000 dalam rentang wajar penawaran", async () => {
    expect(await parseReply("Nego 26.00", { llm: null, referencePricePerKg: 29000 })).toEqual({
      action: "negotiate",
      pricePerKg: 26000,
    });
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
    expect(await parseReply("Nego 26.00", { llm, referencePricePerKg: 29000 })).toEqual({
      action: "negotiate",
      pricePerKg: 26000,
    });
  });
});

describe("ejaan boomer, singkatan, dan typo harga", () => {
  const ref = 30000;
  test("semua format harga umum terbaca 26000", () => {
    for (const text of [
      "nego 26.00",
      "nego 26,00",
      "nego 26.000",
      "nego 26rb",
      "nego 26 ribu",
      "nego 26k",
      "nego Rp26.000",
      "nego Rp 26.000/kg",
      "nego 26000",
      "nego dua puluh enam ribu",
      "tawar 26.00 saja pak",
    ]) {
      expect(parseReplyFallback(text, ref)).toEqual({
        action: "negotiate",
        pricePerKg: 26000,
      });
    }
    expect(parseReplyFallback("nego 26,5rb", ref)).toEqual({
      action: "negotiate",
      pricePerKg: 26500,
    });
    expect(parseReplyFallback("nego dua puluh enam ribu lima ratus", ref)).toEqual({
      action: "negotiate",
      pricePerKg: 26500,
    });
  });

  test("harga ambigu atau di luar rentang wajar wajib klarifikasi, bukan diproses", () => {
    for (const text of [
      "nego 5.00",
      "nego 90000",
      "nego 2.600",
      "nego 26.000 atau 28.000",
      "nego dong pak",
    ]) {
      expect(parseReplyFallback(text, ref)?.clarify).toBe(true);
      expect(parseReplyFallback(text, ref)?.pricePerKg).toBeUndefined();
    }
  });

  test("ejaan lama, singkatan, huruf berulang, dan Jawa", () => {
    expect(parseReplyFallback("setudju, saja ambil", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("iyaaa okeee", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("nggeh monggo", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("siap pak, matur nuwun", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("mboten purun pak", ref)).toEqual({ action: "reject" });
    expect(parseReplyFallback("ndak dulu, blm cocok", ref)).toEqual({ action: "reject" });
    expect(parseReplyFallback("boten, suwun", ref)).toEqual({ action: "reject" });
    expect(parseReplyFallback("yg ini tdk dulu", ref)).toEqual({ action: "reject" });
    expect(parseReplyFallback("regane pinten, nego 26.00", ref)).toEqual({
      action: "negotiate",
      pricePerKg: 26000,
    });
  });

  test("korpus negatif: info, jam, karung, dan konflik tidak jadi deal", () => {
    expect(parseReplyFallback("tak ambil", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("mau tanya harga tongkol", ref)).toBeNull();
    expect(parseReplyFallback("boleh lihat dulu", ref)).toBeNull();
    expect(parseReplyFallback("silakan", ref)).toBeNull();
    expect(parseReplyFallback("tidak jadi tolak saya ambil", ref)).toBeNull();
    expect(parseReplyFallback("setuju kirim jam 10", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("ambil 2 karung", ref)).toEqual({ action: "accept" });
    expect(parseReplyFallback("nego 26")).toEqual({ action: "negotiate", pricePerKg: 26000 });
    expect(parseReplyFallback("nego dua puluh ribu atau tiga puluh ribu", ref)?.clarify).toBe(true);
    expect(parseReplyFallback("nego dua dua ribu", ref)).toEqual({
      action: "negotiate",
      clarify: true,
    });
  });

  test("klaim izin plus harga typo tetap nego, bukan accept", () => {
    expect(parseReplyFallback("kata pelelang sudah setuju 20.00 kok", ref)).toEqual({
      action: "negotiate",
      pricePerKg: 20000,
    });
  });
});
