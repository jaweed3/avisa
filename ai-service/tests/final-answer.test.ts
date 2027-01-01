import { describe, expect, test } from "bun:test";
import { sanitizeFinalAnswer } from "../src/agent/final-answer";
import { tools } from "../src/agent/tools";

describe("jawaban final bebas reasoning bocor", () => {
  test("paragraf reasoning Inggris di awal dibuang, jawaban Indonesia dipertahankan", () => {
    const leaked =
      "The user wants a stock summary. We need to check the tool result first and then answer.\n\n" +
      "Stok tongkol grade A tersisa 50 kg dan piutang terbuka Rp910.000.";
    expect(sanitizeFinalAnswer(leaked)).toBe(
      "Stok tongkol grade A tersisa 50 kg dan piutang terbuka Rp910.000.",
    );
  });

  test("blok think dan penanda reasoning dibuang", () => {
    expect(
      sanitizeFinalAnswer("<think>Let me plan the answer.</think>\n\nDeal terkunci 30 kg."),
    ).toBe("Deal terkunci 30 kg.");
    expect(sanitizeFinalAnswer("Reasoning: I should summarize.\n\nPiutang Rp456.000.")).toBe(
      "Piutang Rp456.000.",
    );
  });

  test("jawaban yang isinya reasoning semua diganti fallback aman", () => {
    const cleaned = sanitizeFinalAnswer("The user asked about stock. I need to answer now.");
    expect(cleaned).not.toContain("The user");
    expect(cleaned.length).toBeGreaterThan(10);
  });

  test("jawaban Indonesia biasa tidak diubah", () => {
    const answer = "Baik Pak, stok tongkol 50 kg. Mau saya susunkan rencananya?";
    expect(sanitizeFinalAnswer(answer)).toBe(answer);
  });
});

describe("cap pembayaran settle", () => {
  test("paid_amount di atas sejuta diterima skema action.request", () => {
    const tool = tools.find((item) => item.name === "action.request");
    if (!tool) throw new Error("tool action.request tidak terdaftar");
    const parsed = tool.input.safeParse({
      kind: "deal.settle",
      deal_id: "deal-1",
      actual_kg: 47,
      paid_amount: 1_500_000,
    });
    expect(parsed.success).toBe(true);
  });
});
