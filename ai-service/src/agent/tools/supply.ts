import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool, type ToolContext } from "../registry";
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

const cookie = (ctx: ToolContext) => ({
  ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
  runId: ctx.runId,
});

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
      const data = await callBackend<{ items: SupplyItem[] }>("/api/supply", cookie(ctx));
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
      "Kebutuhan harian tiap mitra: spesies yang dicari, grade, kg per hari, harga tertinggi yang mau dibayar, dan sisa yang masih bisa dipenuhi hari ini.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<{ items: DemandBoardRow[] }>("/api/demands", cookie(ctx));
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
];
