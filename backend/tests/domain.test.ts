import { describe, expect, test } from "bun:test";
import { allocate, negoFloor, type AllocationCandidate } from "../src/modules/allocation/allocate";
import { remainingMinutes, urgency } from "../src/modules/allocation/freshness";
import { parseIntakeFallback } from "../src/modules/intake/parse";
import { canTransition } from "../src/modules/offers/state";
import type { Partner } from "../src/shared/schemas";

const partners: Partner[] = [
  {
    id: "resto",
    name: "Resto",
    kind: "resto",
    capacityKg: 60,
    grades: ["A"],
    basePrice: 32000,
    yesterdayPrice: 30000,
    tengkulakPrice: 26000,
  },
  {
    id: "pasar",
    name: "Pasar",
    kind: "pasar",
    capacityKg: 80,
    grades: ["A"],
    basePrice: 29000,
    yesterdayPrice: 28000,
    tengkulakPrice: 25500,
  },
  {
    id: "olah",
    name: "Pengolah",
    kind: "pengolah",
    capacityKg: 100,
    grades: ["B"],
    basePrice: 12000,
    yesterdayPrice: 11500,
    tengkulakPrice: 9000,
  },
];

describe("freshness", () => {
  test("grade A jendela 6 jam, es menipis kena penalti", () => {
    const landedAt = new Date("2026-12-29T00:00:00Z");
    const now = new Date("2026-12-29T01:00:00Z");
    expect(remainingMinutes({ grade: "A", ice: "aman", landedAt }, now)).toBe(300);
    expect(remainingMinutes({ grade: "A", ice: "menipis", landedAt }, now)).toBe(270);
    expect(urgency({ grade: "B", ice: "habis", landedAt }, new Date("2026-12-29T03:30:00Z"))).toBe(
      "kritis",
    );
  });
});

const candidates = (used: Record<string, number> = {}): AllocationCandidate[] =>
  partners.map((partner) => ({
    partner,
    freeKg: partner.capacityKg - (used[partner.id] ?? 0),
    offerPricePerKg: partner.basePrice,
  }));

describe("allocate", () => {
  test("120 kg grade A dibagi kapasitas harga tertinggi dulu", () => {
    const lines = allocate({ id: "b1", species: "tongkol", kg: 120, grade: "A" }, candidates());
    expect(lines.map((l) => [l.partnerId, l.kg])).toEqual([
      ["resto", 60],
      ["pasar", 60],
    ]);
    expect(lines[0]?.reason).toContain("tengkulak");
  });
  test("grade B hanya ke pengolah", () => {
    const lines = allocate({ id: "b2", species: "cakalang", kg: 45, grade: "B" }, candidates());
    expect(lines).toHaveLength(1);
    expect(lines[0]?.partnerId).toBe("olah");
  });
  test("batas nego di atas tengkulak dan 90 persen harga dasar", () => {
    expect(negoFloor(29000, 25500)).toBe(26775);
  });
});

describe("parse fallback", () => {
  test("skenario demo terbaca", () => {
    const result = parseIntakeFallback(
      "tongkol 120 kilo grade A, cakalang 45 kilo grade B agak memar, es menipis",
    );
    expect(result.batches).toEqual([
      { species: "tongkol", kg: 120, grade: "A", ice: "menipis" },
      { species: "cakalang", kg: 45, grade: "B", ice: "menipis" },
    ]);
  });
});

describe("state machine offers", () => {
  test("transisi sah dan ilegal", () => {
    expect(canTransition("sent", "accepted")).toBe(true);
    expect(canTransition("sent", "expired")).toBe(true);
    expect(canTransition("negotiating", "accepted")).toBe(true);
    expect(canTransition("accepted", "rejected")).toBe(false);
    expect(canTransition("expired", "accepted")).toBe(false);
  });
});
