import { z } from "zod";
import { listSupply } from "../../modules/allocation/service";
import { listDemandBoard } from "../../modules/demand/service";
import { defineTool, type AnyTool } from "../registry";
import { obj } from "./schema";

export const supplyTools: AnyTool[] = [
  defineTool({
    name: "supply.list",
    description:
      "Daftar batch yang masuk hari ini: id, jenis ikan, kg, grade, kondisi es, harga minta pengepul, dan sisa kg yang belum masuk rencana alokasi.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const items = await listSupply();
      if (items.length === 0) return "Belum ada supply masuk hari ini.";
      return items
        .map((item) => {
          const b = item.batch;
          const ask = b.askPricePerKg === null ? "harga dasar mitra" : `Rp${b.askPricePerKg}/kg`;
          return (
            `batchId=${b.id} ${b.species} ${b.kg}kg grade=${b.grade} es=${b.ice} ` +
            `minta=${ask} teralokasi=${item.allocatedKg}kg sisa=${item.remainingKg}kg`
          );
        })
        .join("; ");
    },
  }),
  defineTool({
    name: "demand.list",
    description:
      "Kebutuhan harian tiap mitra: spesies yang dicari, grade, kg per hari, harga tertinggi yang mau dibayar, dan sisa yang masih bisa dipenuhi hari ini.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const board = await listDemandBoard();
      if (board.length === 0) return "Belum ada kebutuhan mitra yang tercatat.";
      return board
        .map((row) => {
          const d = row.demand;
          return (
            `${row.partnerName} (${d.partnerId}) ${d.species ?? "semua spesies"} ` +
            `grade=${d.grade} ${d.kgPerDay}kg/hari maks Rp${d.maxPricePerKg}/kg ` +
            `sisa=${row.remainingDemandKg}kg sisaKapasitas=${row.capacityFreeKg}kg` +
            (d.active ? "" : " nonaktif")
          );
        })
        .join("; ");
    },
  }),
];
