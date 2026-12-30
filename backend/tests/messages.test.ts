import { describe, expect, test } from "bun:test";
import { formatDeadline, formatRupiah, offerMessage } from "../src/modules/offers/messages";
import { offerOutcomeMessage } from "../src/modules/offers/outcome";

describe("bahasa pesan WhatsApp", () => {
  test("penawaran menyebut ikan, harga, batas waktu, dan cara membalas", () => {
    const text = offerMessage({
      offerId: "abcdef123456",
      species: "tongkol",
      grade: "A",
      kg: 10,
      pricePerKg: 32000,
      deadlineAt: new Date("2026-12-30T00:45:00.000Z"),
    });
    expect(text).toContain("Halo, ini Avisa.");
    expect(text).toContain("tongkol grade A 10 kg");
    expect(text).toContain("Rp32.000/kg");
    expect(text).toContain("balas YA");
    expect(text).toContain("#abcdef");
    expect(text).not.toContain("2026-12-30T");
  });

  test("deadline dan rupiah memakai format Indonesia", () => {
    expect(formatRupiah(4130000)).toBe("Rp4.130.000");
    expect(
      formatDeadline(new Date("2026-12-30T00:45:00.000Z"), new Date("2026-12-29T23:00:00.000Z")),
    ).toBe("hari ini pukul 07.45 WIB");
  });

  test("nego di luar batas tidak membocorkan batas izin ke mitra", () => {
    const text = offerOutcomeMessage({
      status: "negotiating",
      offerId: "abcdef123456",
      pricePerKg: 20000,
      floor: 26775,
    });
    expect(text).toContain("perlu persetujuan pelelang");
    expect(text).not.toContain("26.775");
    expect(text).not.toContain("batas izin");
  });
});
