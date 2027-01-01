import { describe, expect, test } from "bun:test";
import { formatWhatsAppText } from "../src/shared/wa-format";

describe("formatWhatsAppText", () => {
  test("tebal markdown jadi tebal WhatsApp satu asterisk", () => {
    expect(formatWhatsAppText("Batch **tongkol 20 kg** tersimpan, balas **YA**.")).toBe(
      "Batch *tongkol 20 kg* tersimpan, balas *YA*.",
    );
    expect(formatWhatsAppText("__penting__ dan ***sekali***")).toBe("*penting* dan *sekali*");
  });

  test("contoh balasan agent sebelum custom dirapikan", () => {
    const before =
      "Baca ulang untuk Bapak/Ibu:\n\n" +
      "- **Jenis ikan:** tongkol\n- **Kilo:** 20 kg\n\n" +
      "Mohon balas **YA** jika sudah tepat.";
    const after = formatWhatsAppText(before);
    expect(after).toBe(
      "Baca ulang untuk Bapak/Ibu:\n\n" +
        "• *Jenis ikan:* tongkol\n• *Kilo:* 20 kg\n\n" +
        "Mohon balas *YA* jika sudah tepat.",
    );
    expect(after).not.toContain("**");
  });

  test("judul, pagar kode, kode inline, dan blockquote jadi teks biasa", () => {
    const input = "# Laporan\n```\n```\nKode `ed6ef1b7-556f-4e93-bfe9-db2d13a5f0e6`\n> catatan";
    expect(formatWhatsAppText(input)).toBe("Laporan\nKode ed6ef1b7\ncatatan");
  });

  test("tabel markdown jadi baris teks biasa", () => {
    const input = "| Mitra | Kilo |\n| --- | --- |\n| Resto Bahari | 20 kg |";
    expect(formatWhatsAppText(input)).toBe("Mitra: Kilo\nResto Bahari: 20 kg");
  });

  test("UUID penuh dipendekkan, URL undangan tidak disentuh", () => {
    const url = "https://contoh.id/invite/abc-123_token";
    const input = `Rencana 672f6d88-0003-4c5d-a4b6-604bcfe67bb4 siap. Link: ${url}`;
    expect(formatWhatsAppText(input)).toBe(`Rencana 672f6d88 siap. Link: ${url}`);
  });

  test("link markdown diratakan tanpa kehilangan URL", () => {
    expect(formatWhatsAppText("Buka [undangan](https://contoh.id/invite/xyz) ya")).toBe(
      "Buka undangan: https://contoh.id/invite/xyz ya",
    );
  });

  test("teks template yang sudah rapi tidak berubah", () => {
    const template =
      "Halo, ini Avisa. Ada tongkol grade A 20 kg yang kami tawarkan ke Bapak/Ibu di Rp30.000/kg.\n\n" +
      "Kalau cocok, balas YA. Kode penawarannya #ed6ef1.";
    expect(formatWhatsAppText(template)).toBe(template);
  });

  test("sisa ** tak berpasangan dan baris kosong berlebih dibuang", () => {
    expect(formatWhatsAppText("Halo **dunia\n\n\n\nBaris berikut")).toBe(
      "Halo dunia\n\nBaris berikut",
    );
  });
});
