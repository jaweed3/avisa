import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface PendingDecisionsResponse {
  role: "pelelang" | "mitra";
  items: Array<Record<string, unknown>>;
  message: string;
}

/**
 * Status keputusan yang menggantung, dibatasi backend per peran.
 * Pelelang melihat nego, permintaan, batch kritis, dan rencana alokasi yang
 * menunggu dia. Mitra hanya melihat nego, permintaan, dan penawaran miliknya
 * sendiri. Tool ini hanya membaca, tidak memutuskan apa pun.
 */
export const decisionsTools: AnyTool[] = [
  defineTool({
    name: "decisions.list",
    description:
      "Baca keputusan yang sedang menggantung dari data backend. Pakai bila pelelang bertanya " +
      "keputusan apa yang menunggu saya, apa yang belum saya putus, atau ringkasan keputusan " +
      "menggantung. Pakai juga bila mitra bertanya status negonya, status permintaannya, atau " +
      "penawaran untuk dirinya yang belum beres. Backend membatasi data per peran: mitra hanya " +
      "melihat miliknya sendiri tanpa batas harga pelelang, rencana alokasi, atau mitra lain. " +
      "Sampaikan message hasil tool apa adanya, jangan mengarang status, jangan memutuskan, " +
      "dan jangan mengaku sudah menyetujui atau menolak apa pun.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "shared",
    authority: "agent",
    sideEffect: "read",
    handler: async (_input, ctx) => {
      const data = await callBackend<PendingDecisionsResponse>(
        "/api/decisions/pending",
        toolRequestOptions(ctx),
      );
      return data.message;
    },
  }),
];
