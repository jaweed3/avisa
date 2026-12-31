import { describe, expect, test } from "bun:test";
import { allocate, negoFloor, type AllocationCandidate } from "../src/modules/allocation/allocate";
import {
  canServe,
  demandWindowFor,
  offerPriceFor,
  type SupplyBatch,
} from "../src/modules/demand/demand";
import type { Partner, PartnerDemand } from "../src/shared/schemas";

const abon: Partner = {
  id: "abon",
  name: "Pengolah Abon",
  kind: "pengolah",
  capacityKg: 60,
  grades: ["B"],
  basePrice: 11000,
  yesterdayPrice: 10500,
  tengkulakPrice: 8500,
};
const pindang: Partner = {
  id: "pindang",
  name: "Pengolah Pindang",
  kind: "pengolah",
  capacityKg: 100,
  grades: ["B"],
  basePrice: 12000,
  yesterdayPrice: 11500,
  tengkulakPrice: 9000,
};
const umkm: Partner = {
  id: "umkm",
  name: "UMKM Sambal",
  kind: "umkm",
  capacityKg: 40,
  grades: ["B"],
  basePrice: 10000,
  yesterdayPrice: 9800,
  tengkulakPrice: 8000,
};

function demand(over: Partial<PartnerDemand> = {}): PartnerDemand {
  return {
    id: "d1",
    partnerId: "abon",
    species: null,
    grade: "B",
    kgPerDay: 60,
    maxPricePerKg: 12000,
    active: true,
    ...over,
  };
}

function batchB(askPricePerKg: number | null = null, kg = 100): SupplyBatch {
  return { id: "b1", species: "cakalang", kg, grade: "B", askPricePerKg };
}

describe("kebutuhan mitra", () => {
  test("demand cocok dijumlahkan kg/hari-nya, plafon harga dibatasi harga dasar mitra", () => {
    const demands = [
      demand({ id: "d1", kgPerDay: 30, maxPricePerKg: 13000 }),
      demand({ id: "d2", species: "cakalang", kgPerDay: 20, maxPricePerKg: 12000 }),
    ];
    const window = demandWindowFor(abon, batchB(), demands);
    expect(window.kgPerDay).toBe(50);
    expect(window.ceilingPricePerKg).toBe(11000);
  });

  test("mitra dengan demand aktif yang tidak cocok spesies/grade tidak ditawari", () => {
    const demands = [demand({ species: "kakap", grade: "A" })];
    expect(demandWindowFor(abon, batchB(), demands)).toEqual({
      kgPerDay: 0,
      ceilingPricePerKg: 0,
    });
  });

  test("mitra tanpa demand sama sekali memakai perilaku lama: kapasitas dan harga dasar", () => {
    const window = demandWindowFor(abon, batchB(), []);
    expect(window.kgPerDay).toBe(Number.POSITIVE_INFINITY);
    expect(window.ceilingPricePerKg).toBe(11000);
  });

  test("mitra yang semua demand-nya nonaktif tidak ditawari", () => {
    const demands = [demand({ active: false })];
    expect(demandWindowFor(abon, batchB(), demands)).toEqual({
      kgPerDay: 0,
      ceilingPricePerKg: 0,
    });
  });

  test("harga penawaran disusun dengan pembanding harga kemarin dan harga tengkulak", () => {
    // Tanpa harga minta pengepul: kemarin lebih rendah -> harga ikut turun.
    expect(offerPriceFor(abon, batchB())).toBe(10500);
    // Harga minta pengepul menang kalau diisi.
    expect(offerPriceFor(abon, batchB(10500))).toBe(10500);
    // Kemarin lebih tinggi dari harga dasar -> harga ditahan di harga dasar.
    expect(offerPriceFor({ ...abon, yesterdayPrice: 12500 }, batchB())).toBe(11000);
    // Batas bawah tengkulak: 8.500 x 1,05 = 8.925, harga tak turun di bawah itu.
    expect(offerPriceFor({ ...abon, yesterdayPrice: 8000 }, batchB())).toBe(8925);
  });

  test("mitra yang batas bawah tengkulaknya di atas plafon tidak ditawari", () => {
    const tipis: Partner = { ...abon, basePrice: 8500, yesterdayPrice: 8000, tengkulakPrice: 8500 };
    const window = demandWindowFor(tipis, batchB(), [demand({ maxPricePerKg: 12000 })]);
    expect(window.ceilingPricePerKg).toBe(8500);
    expect(offerPriceFor(tipis, batchB())).toBe(8925);
    expect(canServe(tipis, batchB(), window)).toBe(false);
    // Kalau harga minta pengepul di bawah plafon, mitra tetap bisa ditawari.
    expect(canServe(tipis, batchB(8500), window)).toBe(true);
  });

  test("ketidakcocokan grade dan harga di atas plafon menyaring mitra", () => {
    expect(canServe(abon, batchB(), { kgPerDay: 50, ceilingPricePerKg: 11000 })).toBe(true);
    expect(canServe(abon, batchB(12500), { kgPerDay: 50, ceilingPricePerKg: 11000 })).toBe(false);
    expect(
      canServe(
        abon,
        { id: "x", species: "cakalang", kg: 10, grade: "A", askPricePerKg: null },
        {
          kgPerDay: 50,
          ceilingPricePerKg: 11000,
        },
      ),
    ).toBe(false);
  });
});

describe("alokasi berbasis kandidat", () => {
  const candidates = (): AllocationCandidate[] => [
    { partner: umkm, freeKg: 40, offerPricePerKg: 10000 },
    { partner: abon, freeKg: 20, offerPricePerKg: 10500 },
    { partner: pindang, freeKg: 100, offerPricePerKg: 12000 },
  ];

  test("harga penawaran tertinggi dilayani dulu, freeKg berkurang lintas batch", () => {
    const list = candidates();
    const first = allocate(batchB(null, 110), list);
    expect(first.map((l) => [l.partnerId, l.kg, l.pricePerKg])).toEqual([
      ["pindang", 100, 12000],
      ["abon", 10, 10500],
    ]);
    const second = allocate(batchB(null, 60), list);
    // Sisa kandidat: abon 10 kg (harga lebih tinggi), lalu umkm 40 kg; batch 60 kg belum penuh.
    expect(second.map((l) => [l.partnerId, l.kg, l.pricePerKg])).toEqual([
      ["abon", 10, 10500],
      ["umkm", 40, 10000],
    ]);
    expect(second[0]?.reason).toContain("kapasitas bebas");
  });

  test("batas nego memakai harga minta pengepul", () => {
    expect(negoFloor(31000, 26000)).toBe(27900);
    expect(negoFloor(10500, 8500)).toBe(9450);
  });
});
