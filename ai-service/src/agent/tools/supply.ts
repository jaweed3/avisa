import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface SupplyItem {
  batch: {
    id: string;
    species: string;
    kg: number;
    grade: string;
    ice: string;
    ask_price_per_kg: number | null;
  };
  allocated_kg: number;
  remaining_kg: number;
  freshness_minutes_left: number;
  urgency: string;
}

interface DemandBoardRow {
  demand: {
    partner_id: string;
    species: string | null;
    grade: string;
    kg_per_day: number;
    max_price_per_kg: number;
    active: boolean;
  };
  partner_name: string;
  capacity_free_kg: number;
  remaining_demand_kg: number;
}

export const supplyTools: AnyTool[] = [
  defineTool({
    name: "supply.list",
    description:
      "Daftar batch yang masuk hari ini: id, jenis ikan, kg, grade, kondisi es, harga minta pengepul, sisa kg yang belum masuk rencana alokasi, dan sisa jam kesegarannya.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: SupplyItem[] }>(
        "/api/supply",
        toolRequestOptions(ctx),
      );
      if (data.items.length === 0) return "Belum ada supply masuk hari ini.";
      return data.items
        .map((item) => {
          const b = item.batch;
          const ask =
            b.ask_price_per_kg === null ? "harga dasar mitra" : `Rp${b.ask_price_per_kg}/kg`;
          return (
            `batchId=${b.id} ${b.species} ${b.kg}kg grade=${b.grade} es=${b.ice} ` +
            `minta=${ask} teralokasi=${item.allocated_kg}kg sisa=${item.remaining_kg}kg ` +
            `kesegaran=${item.freshness_minutes_left}menit urgensi=${item.urgency}`
          );
        })
        .join("; ");
    },
  }),
  defineTool({
    name: "demand.list",
    description:
      "Kebutuhan harian tiap mitra: spesies yang dicari, grade, kg per hari, harga tertinggi yang mau dibayar, dan sisa yang masih bisa dipenuhi hari ini. Mitra hanya melihat kebutuhannya sendiri.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "shared",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: DemandBoardRow[] }>(
        "/api/demands",
        toolRequestOptions(ctx),
      );
      if (data.items.length === 0) return "Belum ada kebutuhan mitra yang tercatat.";
      return data.items
        .map((row) => {
          const d = row.demand;
          return (
            `${row.partner_name} (${d.partner_id}) ${d.species ?? "semua spesies"} ` +
            `grade=${d.grade} ${d.kg_per_day}kg/hari maks Rp${d.max_price_per_kg}/kg ` +
            `sisa=${row.remaining_demand_kg}kg sisaKapasitas=${row.capacity_free_kg}kg` +
            (d.active ? "" : " nonaktif")
          );
        })
        .join("; ");
    },
  }),
  defineTool({
    name: "demand.upsert",
    description:
      "Simpan kebutuhan harian mitra: spesies (kosongkan untuk semua), grade, kg per hari, dan plafon harga. Mitra hanya bisa mengubah kebutuhannya sendiri; pelelang wajib menyebut partner_id.",
    input: z
      .object({
        partner_id: z.string().min(1).max(64).optional(),
        species: z.string().min(1).max(60).nullable().optional(),
        grade: z.enum(["A", "B"]),
        kg_per_day: z.number().positive().max(1_000_000),
        max_price_per_kg: z.number().int().positive().max(1_000_000_000),
        active: z.boolean().optional(),
      })
      .strict(),
    parameters: obj(
      {
        partner_id: { type: "string" },
        species: { type: ["string", "null"] },
        grade: { type: "string", enum: ["A", "B"] },
        kg_per_day: { type: "number" },
        max_price_per_kg: { type: "integer" },
        active: { type: "boolean" },
      },
      ["grade", "kg_per_day", "max_price_per_kg"],
    ),
    permission: "shared",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) =>
      `demand:${demandOwner(input)}:${input.species ?? "semua"}:${input.grade}:` +
      `${input.kg_per_day}:${input.max_price_per_kg}:${input.active ?? true}`,
    handler: async (input, ctx) => {
      const data = await callBackend<{
        demand: {
          partner_id: string;
          species: string | null;
          grade: string;
          kg_per_day: number;
          max_price_per_kg: number;
          active: boolean;
        };
      }>("/api/demands", {
        method: "POST",
        body: {
          ...(input.partner_id !== undefined ? { partner_id: input.partner_id } : {}),
          species: input.species ?? null,
          grade: input.grade,
          kg_per_day: input.kg_per_day,
          max_price_per_kg: input.max_price_per_kg,
          active: input.active ?? true,
        },
        ...toolRequestOptions(ctx),
      });
      const d = data.demand;
      return (
        `Kebutuhan tersimpan: ${d.partner_id} ${d.species ?? "semua spesies"} grade=${d.grade} ` +
        `${d.kg_per_day}kg/hari maks Rp${d.max_price_per_kg}/kg${d.active ? "" : " (nonaktif)"}.`
      );
    },
  }),
];

/** Kunci idempotensi demand: mitra memakai id dirinya sendiri, pelelang menyebut partner. */
function demandOwner(input: { partner_id?: string }): string {
  return input.partner_id ?? "self";
}
