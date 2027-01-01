import { describe, expect, test } from "bun:test";
import {
  escalationMessage,
  formatDeadline,
  formatRupiah,
  offerMessage,
} from "../src/modules/offers/messages";
import { humanOfferErrorMessage, offerOutcomeMessage } from "../src/modules/offers/outcome";
import { ConflictError } from "../src/shared/errors";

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
    expect(text).not.toContain("Halo, ini Avisa.");
    expect(text).toStartWith("Ada tongkol grade A 10 kg");
    expect(text).toContain("tongkol grade A 10 kg");
    expect(text).toContain("Rp32.000/kg");
    expect(text).toContain("balas YA");
    expect(text).not.toContain("#abcdef");
    expect(text).not.toContain("2026-12-30T");
  });

  test("deadline dan rupiah memakai format Indonesia", () => {
    expect(formatRupiah(4130000)).toBe("Rp4.130.000");
    expect(
      formatDeadline(new Date("2026-12-30T00:45:00.000Z"), new Date("2026-12-29T23:00:00.000Z")),
    ).toBe("hari ini pukul 07.45 WIB");
  });

  test("nego di bawah harga wajar luwes dan tidak membocorkan batas ke mitra", () => {
    const text = offerOutcomeMessage({
      status: "negotiating",
      offerId: "abcdef123456",
      pricePerKg: 20000,
      floor: 26775,
    });
    expect(text).toContain("Maaf Pak/Bu, usulan *Rp20.000/kg*");
    expect(text).toContain("di bawah harga yang biasa kami terima");
    expect(text).toContain("Saya tanyakan dulu ke pelelangnya ya");
    expect(text).not.toContain("26.775");
    expect(text).not.toContain("batas izin");
    expect(text).not.toContain("klaim");
    expect(text).not.toContain("#abcdef");
  });

  test("reject hanya bilang dialihkan bila redistribusi benar-benar terjadi", () => {
    const blocked = offerOutcomeMessage({
      status: "rejected",
      offerId: "abcdef123456",
      redistributed: null,
    });
    expect(blocked).not.toContain("mitra lain");
    expect(blocked).toContain("semoga penawaran berikutnya lebih cocok");
    const moved = offerOutcomeMessage({
      status: "rejected",
      offerId: "abcdef123456",
      redistributed: { partnerName: "Pasar Segar" } as never,
    });
    expect(moved).toContain("saya tawarkan ke mitra lain dulu");
  });

  test("error domain dipetakan ke kalimat manusia, bukan mentah", () => {
    const text = humanOfferErrorMessage(
      new ConflictError(
        "Offer sedang nego di luar batas izin, butuh approval eksplisit pelelang.",
        "ESCALATED_NEGOTIATION_LOCKED",
      ),
    );
    expect(text).toContain("masih saya tanyakan ke pelelang");
    expect(text).not.toContain("batas izin");
    expect(text).not.toContain("approval");
  });

  test("nego disetujui pelelang dikabari sebagai kabar baik plus subtotal", () => {
    const deal = { kg: 20, pricePerKg: 26000, receivable: 520000 } as never;
    const approved = offerOutcomeMessage({
      status: "accepted",
      offerId: "abcdef123456",
      deal,
      via: "pelelang",
    });
    expect(approved).toContain("Alhamdulillah Pak/Bu, pelelangnya setuju sama harga negonya.");
    expect(approved).toContain("Jadi 20 kg x *Rp26.000/kg*, subtotalnya *Rp520.000*.");
    expect(approved).not.toContain("Siap, terima kasih.");
    const inBounds = offerOutcomeMessage({
      status: "accepted",
      offerId: "abcdef123456",
      deal,
      via: "negotiate",
    });
    expect(inBounds).toContain("usulan *Rp26.000/kg* bisa kami terima");
    expect(inBounds).toContain("subtotalnya *Rp520.000*");
  });

  test("permintaan keputusan ke pelelang jelas perannya dan tanpa bahasa internal", () => {
    const text = escalationMessage({
      partnerName: "Resto Bahari",
      offerId: "abcdef123456",
      kg: 20,
      pricePerKg: 20000,
      floor: 27300,
    });
    expect(text).toContain("Untuk Bapak/Ibu pelelang");
    expect(text).toContain("Resto Bahari mengusulkan *Rp20.000/kg*");
    expect(text).not.toContain("batas izin");
    expect(text).not.toContain("eskalasi");
    expect(text).not.toContain("#abcdef");
  });
});
