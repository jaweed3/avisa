import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";
import { ValidationError } from "../../shared/errors";

const pendingDecisionsResponseSchema = z.object({ message: z.string().min(1) }).passthrough();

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
      const data = await callBackend<unknown>("/api/decisions/pending", toolRequestOptions(ctx));
      const parsed = pendingDecisionsResponseSchema.safeParse(data);
      if (!parsed.success) {
        throw new ValidationError(
          "Respons backend daftar keputusan tidak sah.",
          "BACKEND_RESPONSE_INVALID",
        );
      }
      return parsed.data.message;
    },
  }),
];
