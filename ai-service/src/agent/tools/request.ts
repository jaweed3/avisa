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

interface PartnerWaitlist {
  id: string;
  status: string;
  species: string;
  grade: string | null;
  requested_kg: number;
  remaining_kg: number;
  proposed_price_per_kg: number | null;
  max_price_per_kg: number | null;
  expires_at: string | null;
  message: string;
}

interface PartnerWaitlistResult {
  waitlist: PartnerWaitlist | null;
  message: string;
}

/**
 * Permintaan ikan dari mitra: backend yang menghitung ketersediaan dan harga
 * penawaran (quote) serta mencatat antrean tunggu (waitlist) bila mitra
 * menyetujui antre. Kedua tool tidak menahan stok dan tidak menyetujui apa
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
        kg: z.coerce.number().positive().max(1_000_000),
        grade: z.enum(["A", "B"]).optional(),
        proposed_price_per_kg: z.coerce.number().int().positive().max(1_000_000_000).optional(),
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
  defineTool({
    name: "request.waitlist",
    description:
      "Khusus mitra: catat antrean tunggu mitra (action join) atau batalkan antreannya " +
      "(action cancel). Panggil hanya bila mitra menyetujui antre, langsung bilang kabari kalau " +
      "ada lagi, mengoreksi antrean yang sudah tercatat (join lagi dengan nilai koreksinya), atau " +
      "meminta batal antre (cancel). Jangan mencatat antrean tanpa persetujuan mitra. Sertakan " +
      "jenis ikan, kg, dan grade yang disebut mitra atau yang jelas dari permintaan terakhirnya. " +
      "proposed_price_per_kg adalah harga usulan mitra persis seperti yang ia sebut, sedangkan " +
      "max_price_per_kg adalah plafon harga maksimal yang mitra sanggupi; keduanya jangan " +
      "tertukar, dan jangan jadikan harga usulan sebagai plafon atau sebaliknya. Tool ini hanya " +
      "mencatat antrean: tidak menahan stok, tidak menyetujui apa pun, dan tidak membuat deal, " +
      "jadi jangan menjanjikan stok atau harga akan tersedia. Jawaban akhir memakai message dari " +
      "hasil tool apa adanya.",
    input: z
      .object({
        action: z.enum(["join", "cancel"]),
        species: z.string().min(1).max(60).optional(),
        kg: z.coerce.number().positive().max(1_000_000).optional(),
        grade: z.enum(["A", "B"]).optional(),
        proposed_price_per_kg: z.coerce.number().int().positive().max(1_000_000_000).optional(),
        max_price_per_kg: z.coerce.number().int().positive().max(1_000_000_000).optional(),
      })
      .strict(),
    parameters: obj(
      {
        action: { type: "string", enum: ["join", "cancel"] },
        species: { type: "string" },
        kg: { type: "number" },
        grade: { type: "string", enum: ["A", "B"] },
        proposed_price_per_kg: { type: "integer" },
        max_price_per_kg: { type: "integer" },
      },
      ["action"],
    ),
    permission: "mitra",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) =>
      `waitlist:${input.action}:${input.species?.trim().toLowerCase() ?? "-"}:` +
      `${input.kg ?? "-"}:${input.grade ?? "-"}:` +
      `${input.proposed_price_per_kg ?? "-"}:${input.max_price_per_kg ?? "-"}`,
    handler: async (input, ctx) => {
      const data = await callBackend<PartnerWaitlistResult>("/api/partner-requests/waitlist", {
        method: "POST",
        body: {
          action: input.action,
          ...(input.species !== undefined ? { species: input.species } : {}),
          ...(input.kg !== undefined ? { kg: input.kg } : {}),
          ...(input.grade !== undefined ? { grade: input.grade } : {}),
          ...(input.proposed_price_per_kg !== undefined
            ? { proposed_price_per_kg: input.proposed_price_per_kg }
            : {}),
          ...(input.max_price_per_kg !== undefined
            ? { max_price_per_kg: input.max_price_per_kg }
            : {}),
        },
        ...toolRequestOptions(ctx),
      });
      const disclaimer =
        "Antrean ini tidak menahan stok, tidak menyetujui apa pun, dan bukan deal. ";
      if (data.waitlist === null) {
        return `${disclaimer}Pesan untuk mitra, pakai apa adanya: ${data.message}`;
      }
      const w = data.waitlist;
      const waitlistMessage =
        w.message && w.message !== data.message ? `Pesan antrean: ${w.message} ` : "";
      return (
        `Antrean mitra waitlistId=${w.id} status=${w.status} ${w.species} ` +
        `grade=${w.grade ?? "tidak disebut"} diminta=${w.requested_kg}kg ` +
        `sisaAntre=${w.remaining_kg}kg hargaUsulan=${rupiah(w.proposed_price_per_kg)}/kg ` +
        `plafonMaksimal=${rupiah(w.max_price_per_kg)}/kg ` +
        `berlakuSampai=${w.expires_at ?? "tidak disebut"}. ` +
        disclaimer +
        waitlistMessage +
        `Pesan untuk mitra, pakai apa adanya: ${data.message}`
      );
    },
  }),
];
