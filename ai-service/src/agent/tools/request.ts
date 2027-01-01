import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface QuoteAlternative {
  species: string;
  grade: string;
  kg: number;
  price_per_kg: number;
  subtotal: number;
}

interface PartnerRequestQuote {
  id: string;
  status: string;
  species: string;
  grade: string;
  requested_kg: number;
  fulfilled_kg: number;
  price_per_kg: number | null;
  subtotal: number | null;
  quote_expires_at: string | null;
  hold_minutes: number | null;
  below_floor: boolean;
  alternatives: QuoteAlternative[];
  message: string;
}

function rupiah(value: number | null): string {
  return value === null ? "belum ada" : `Rp${value}`;
}

/**
 * Permintaan ikan dari mitra: backend yang menghitung ketersediaan dan harga
 * penawaran (quote). Tool ini tidak menahan stok dan tidak menyetujui apa
 * pun; penahanan baru terjadi bila mitra membalas AMBIL dan backend
 * memprosesnya secara deterministik di luar agent.
 */
export const requestTools: AnyTool[] = [
  defineTool({
    name: "request.quote",
    description:
      "Khusus mitra: minta penawaran (quote) untuk ikan tertentu yang diminta atau ditanyakan mitra, " +
      "dengan jenis ikan dan kg, plus grade dan harga usulan bila mitra menyebutnya. Typo nama spesies " +
      "dinormalisasi seperlunya ke nama ikan yang dimaksud. Harga usulan mitra diteruskan apa adanya " +
      "sebagai proposed_price_per_kg, jangan diterima atau ditolak sendiri. Jangan mengarang stok, " +
      "harga, atau ketersediaan sebelum tool menjawab. Tool ini tidak menahan stok, tidak menyetujui, " +
      "dan tidak membuat deal. Jawaban akhir memakai angka dan message dari hasil tool apa adanya; " +
      "mitra membalas AMBIL untuk menahan sesuai penawaran itu.",
    input: z
      .object({
        species: z.string().min(1).max(60),
        kg: z.number().positive().max(1_000_000),
        grade: z.enum(["A", "B"]).optional(),
        proposed_price_per_kg: z.number().int().positive().max(1_000_000_000).optional(),
      })
      .strict(),
    parameters: obj(
      {
        species: { type: "string" },
        kg: { type: "number" },
        grade: { type: "string", enum: ["A", "B"] },
        proposed_price_per_kg: { type: "integer" },
      },
      ["species", "kg"],
    ),
    permission: "mitra",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) =>
      `quote:${input.species}:${input.kg}:${input.grade ?? "-"}:` +
      `${input.proposed_price_per_kg ?? "-"}`,
    handler: async (input, ctx) => {
      const data = await callBackend<{ request: PartnerRequestQuote }>(
        "/api/partner-requests/quote",
        {
          method: "POST",
          body: {
            species: input.species,
            kg: input.kg,
            ...(input.grade !== undefined ? { grade: input.grade } : {}),
            ...(input.proposed_price_per_kg !== undefined
              ? { proposed_price_per_kg: input.proposed_price_per_kg }
              : {}),
          },
          ...toolRequestOptions(ctx),
        },
      );
      const r = data.request;
      const alternatives =
        r.alternatives.length === 0
          ? "tidak ada"
          : r.alternatives
              .map(
                (alt) =>
                  `${alt.species} grade=${alt.grade} ${alt.kg}kg ` +
                  `${rupiah(alt.price_per_kg)}/kg subtotal=${rupiah(alt.subtotal)}`,
              )
              .join(", ");
      return (
        `Quote permintaan requestId=${r.id} status=${r.status} ${r.species} grade=${r.grade} ` +
        `diminta=${r.requested_kg}kg bisaDipenuhi=${r.fulfilled_kg}kg ` +
        `harga=${rupiah(r.price_per_kg)}/kg subtotal=${rupiah(r.subtotal)} ` +
        `berlakuSampai=${r.quote_expires_at ?? "tidak disebut"} ` +
        `masaTahan=${r.hold_minutes === null ? "tidak disebut" : `${r.hold_minutes}menit`} ` +
        `diBawahBatas=${r.below_floor ? "ya" : "tidak"}. ` +
        `Alternatif: ${alternatives}. ` +
        `Stok belum ditahan dan belum ada persetujuan apa pun. ` +
        `Pesan untuk mitra, pakai apa adanya: ${r.message}`
      );
    },
  }),
];
