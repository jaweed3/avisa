import { z } from "zod";
import {
  approveAllocation,
  confirmBatches,
  dailyReport,
  expireOffers,
  listDeals,
  listOffers,
  listPartners,
  planAllocation,
  redistributeOffer,
  respondOffer,
  sendOffers,
  settleDeal,
} from "../../infra/db/repo";
import { parseIntake } from "../../modules/intake/service";
import { batchInputSchema, respondSchema } from "../../shared/schemas";
import { defineTool, type AnyTool } from "../registry";

const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
});

export const tools: AnyTool[] = [
  defineTool({
    name: "intake.parse",
    description: "Parse teks pelelang jadi batch terstruktur untuk baca ulang, belum tersimpan.",
    input: z.object({ text: z.string().min(1) }),
    parameters: obj({ text: { type: "string" } }, ["text"]),
    permission: "pelelang",
    sideEffect: "read",
    handler: async (input) => {
      const result = await parseIntake(input.text);
      return `Terbaca ${result.batches.length} batch (${result.source}): ${JSON.stringify(result.batches)}. ${result.warnings.join(" ")}`;
    },
  }),
  defineTool({
    name: "intake.confirm",
    description: "Simpan batch hasil koreksi pelelang.",
    input: z.object({ batches: z.array(batchInputSchema).min(1) }),
    parameters: obj({ batches: { type: "array" } }, ["batches"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input) => {
      const rows = await confirmBatches(input.batches.map((b) => ({ ...b, ice: b.ice ?? "aman" })));
      return `Batch tersimpan: ${rows.map((r) => `${r.species} ${r.kg}kg id=${r.id}`).join(", ")}.`;
    },
  }),
  defineTool({
    name: "allocation.plan",
    description: "Susun rencana alokasi draft dari batch terkonfirmasi, belum terkirim.",
    input: z.object({ batchIds: z.array(z.string()).min(1) }),
    parameters: obj({ batchIds: { type: "array", items: { type: "string" } } }, ["batchIds"]),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input) => {
      const plan = await planAllocation(input.batchIds);
      return `Rencana ${plan.id} draft: ${plan.items.map((i) => `${i.partnerName} ${i.kg}kg Rp${i.pricePerKg}`).join(", ")}. Menunggu approval pelelang.`;
    },
  }),
  defineTool({
    name: "allocation.approve",
    description: "Approve rencana alokasi, penawaran langsung terkirim ke mitra.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang",
    sideEffect: "external",
    idempotencyKey: (input) => `approve:${input.allocationId}`,
    handler: async (input) => {
      const result = await approveAllocation(input.allocationId);
      return `Alokasi ${result.id} approved, penawaran terkirim (outbox simulasi WhatsApp): ${result.offers.map((o) => `${o.partnerId} offerId=${o.id} ${o.kg}kg Rp${o.pricePerKg}`).join(", ")}.`;
    },
  }),
  defineTool({
    name: "offers.send",
    description: "Kirim penawaran untuk alokasi yang sudah approved.",
    input: z.object({ allocationId: z.string() }),
    parameters: obj({ allocationId: { type: "string" } }, ["allocationId"]),
    permission: "pelelang_approved",
    sideEffect: "external",
    idempotencyKey: (input) => `send:${input.allocationId}`,
    handler: async (input) => {
      const sent = await sendOffers(input.allocationId);
      return `${sent.length} penawaran terkirim.`;
    },
  }),
  defineTool({
    name: "offers.respond",
    description: "Catat respons mitra: accept, reject, atau negotiate harga/kilo.",
    input: z.object({ offerId: z.string() }).merge(respondSchema),
    parameters: obj(
      {
        offerId: { type: "string" },
        action: { type: "string", enum: ["accept", "reject", "negotiate"] },
        pricePerKg: { type: ["number", "null"] },
        kg: { type: ["number", "null"] },
        approvedByPelelang: { type: "boolean" },
      },
      ["offerId", "action"],
    ),
    permission: "partner_own_offer",
    sideEffect: "write",
    handler: async (input, ctx) => {
      const result = await respondOffer(
        input.offerId,
        {
          action: input.action,
          pricePerKg: input.pricePerKg ?? undefined,
          kg: input.kg ?? undefined,
          note: input.note ?? undefined,
          approvedByPelelang: input.approvedByPelelang,
        },
        ctx.role === "mitra" ? ctx.actorId : undefined,
      );
      return `Offer ${input.offerId}: ${result.next}`;
    },
  }),
  defineTool({
    name: "offers.redistribute",
    description: "Alihkan jatah penawaran ditolak/kedaluwarsa ke mitra berikutnya.",
    input: z.object({ offerId: z.string() }),
    parameters: obj({ offerId: { type: "string" } }, ["offerId"]),
    permission: "pelelang_approved",
    sideEffect: "external",
    idempotencyKey: (input) => `redistribute:${input.offerId}`,
    handler: async (input) => {
      const next = await redistributeOffer(input.offerId);
      return next
        ? `Jatah dialihkan ke ${next.partnerName}, ${next.kg} kg.`
        : "Tidak ada mitra pengganti.";
    },
  }),
  defineTool({
    name: "offers.expire",
    description: "Tandai penawaran lewat deadline sebagai expired lalu redistribusi.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "write",
    handler: async () => {
      const results = await expireOffers();
      return results.length
        ? results
            .map(
              (r) =>
                `Offer ${r.expired} expired${r.redistributed ? `, dialihkan ke ${r.redistributed.partnerName} offerId=${r.redistributed.id} ${r.redistributed.kg}kg` : ", tanpa pengganti"}.`,
            )
            .join(" ")
        : "Tidak ada penawaran kedaluwarsa.";
    },
  }),
  defineTool({
    name: "offers.list",
    description: "Daftar penawaran beserta id, mitra, kilo, harga, dan statusnya.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const [rows, partnerRows] = await Promise.all([listOffers(), listPartners()]);
      const name = (id: string) => partnerRows.find((p) => p.id === id)?.name ?? id;
      return rows.length
        ? rows
            .map(
              (o) =>
                `${name(o.partnerId)} offerId=${o.id} ${o.kg}kg Rp${o.pricePerKg} status=${o.status}`,
            )
            .join("; ")
        : "Belum ada penawaran.";
    },
  }),
  defineTool({
    name: "deals.list",
    description: "Daftar deal terkunci dan piutang.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const rows = await listDeals();
      return rows.length
        ? rows
            .map((d) => `${d.kg}kg Rp${d.pricePerKg} piutang Rp${d.receivable} ${d.status}`)
            .join("; ")
        : "Belum ada deal.";
    },
  }),
  defineTool({
    name: "deals.settle",
    description: "Selesaikan deal dengan kilo timbang asli dan pembayaran.",
    input: z.object({
      dealId: z.string(),
      actualKg: z.number().nonnegative(),
      paidAmount: z.number().nonnegative().default(0),
    }),
    parameters: obj(
      { dealId: { type: "string" }, actualKg: { type: "number" }, paidAmount: { type: "number" } },
      ["dealId", "actualKg"],
    ),
    permission: "pelelang",
    sideEffect: "write",
    handler: async (input) => {
      const deal = await settleDeal(input.dealId, input.actualKg, input.paidAmount ?? 0);
      return `Deal settled, piutang Rp${deal.receivable}, sisa Rp${deal.outstanding}.`;
    },
  }),
  defineTool({
    name: "report.daily",
    description: "Laporan akhir hari: kg, nilai, piutang, penawaran gagal.",
    input: z.object({}),
    parameters: obj({}, []),
    permission: "pelelang",
    sideEffect: "read",
    handler: async () => {
      const r = await dailyReport();
      return `Total ${r.totalKg}kg, terdeal ${r.dealtKg}kg, nilai Rp${r.totalValue}, piutang Rp${r.outstandingReceivable}, expired ${r.expiredOffers}, ditolak ${r.rejectedOffers}.`;
    },
  }),
];
