import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface ConfirmationResponse {
  id: string;
  kind: string;
  summary: string;
  status: string;
  expires_at: string;
}

const PENDING_KINDS = [
  "allocation.approve",
  "deal.settle",
  "deal.pay",
  "deal.cancel",
  "batch.downgrade",
  "report.closeDay",
] as const;

/** Susun payload sesuai jenis aksi; backend tetap memvalidasi bentuknya. */
function buildPayload(input: Record<string, unknown>): Record<string, unknown> {
  const kind = input.kind as (typeof PENDING_KINDS)[number];
  switch (kind) {
    case "allocation.approve":
      return { allocation_id: input.allocation_id };
    case "deal.settle":
      return {
        deal_id: input.deal_id,
        actual_kg: input.actual_kg,
        paid_amount: input.paid_amount,
      };
    case "deal.pay":
      return { deal_id: input.deal_id, amount: input.amount };
    case "deal.cancel":
      return {
        deal_id: input.deal_id,
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
      };
    case "batch.downgrade":
      return { batch_id: input.batch_id };
    default:
      return {};
  }
}

export const confirmTools: AnyTool[] = [
  defineTool({
    name: "action.request",
    description:
      "Siapkan permintaan konfirmasi manusia untuk aksi yang hanya boleh diputuskan manusia: " +
      "approve alokasi draft, settle deal (timbang aktual + dibayar), catat pelunasan, batal deal, " +
      "turunkan grade batch, atau tutup hari. TIDAK mengeksekusi aksi; pengguna cukup membalas YA atau BATAL di chat.",
    input: z
      .object({
        kind: z.enum(PENDING_KINDS),
        allocation_id: z.string().min(1).max(64).optional(),
        deal_id: z.string().min(1).max(64).optional(),
        actual_kg: z.number().nonnegative().max(1_000_000).optional(),
        paid_amount: z.number().nonnegative().max(1_000_000).optional(),
        amount: z.number().int().positive().max(1_000_000_000).optional(),
        reason: z.string().min(1).max(200).optional(),
        batch_id: z.string().min(1).max(64).optional(),
      })
      .strict(),
    parameters: obj(
      {
        kind: { type: "string", enum: [...PENDING_KINDS] },
        allocation_id: { type: "string" },
        deal_id: { type: "string" },
        actual_kg: { type: "number" },
        paid_amount: { type: "number" },
        amount: { type: "integer" },
        reason: { type: "string" },
        batch_id: { type: "string" },
      },
      ["kind"],
    ),
    permission: "pelelang",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: (input) => `action:${input.kind}:${JSON.stringify(buildPayload(input))}`,
    handler: async (input, ctx) => {
      const payload = buildPayload(input as Record<string, unknown>);
      const data = await callBackend<ConfirmationResponse>("/api/agent/confirmations", {
        method: "POST",
        body: { kind: input.kind, payload },
        ...toolRequestOptions(ctx),
      });
      return (
        `Permintaan konfirmasi disiapkan (berlaku 10 menit): ${data.summary}. ` +
        "Sampaikan ke pengguna dan minta ia membalas YA untuk menjalankan atau BATAL untuk membatalkan. " +
        "Jangan mengaku aksi sudah dijalankan sebelum pengguna membalas YA."
      );
    },
  }),
];
