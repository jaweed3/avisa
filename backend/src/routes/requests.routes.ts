import { Elysia } from "elysia";
import { z } from "zod";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { quotePartnerRequest, REQUEST_HOLD_MINUTES } from "../modules/requests/service";
import { ValidationError } from "../shared/errors";
import { MAX_KG, MAX_MONEY } from "../shared/limits";

const quoteSchema = z
  .object({
    species: z.string().trim().min(1).max(60),
    kg: z.number().positive().max(MAX_KG),
    grade: z.enum(["A", "B"]).optional(),
    proposed_price_per_kg: z.number().int().positive().max(MAX_MONEY).optional(),
  })
  .strict();

export const requestsRoutes = new Elysia().post(
  "/partner-requests/quote",
  async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["mitra"]);
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        "Permintaan ikan tidak valid.",
        "VALIDATION_ERROR",
        parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      );
    }
    const quote = await quotePartnerRequest(
      actor.partnerId!,
      {
        species: parsed.data.species,
        kg: parsed.data.kg,
        grade: parsed.data.grade,
        proposedPricePerKg: parsed.data.proposed_price_per_kg,
      },
      new Date(),
      auditContext(request, actor),
    );
    const row = quote.request;
    return ok("Ketersediaan untuk mitra berhasil dicek.", {
      request: {
        id: row.id,
        status: row.status,
        species: row.species,
        grade: row.grade,
        requested_kg: row.requestedKg,
        fulfilled_kg: row.fulfilledKg,
        price_per_kg: row.pricePerKg,
        subtotal: row.subtotal,
        proposed_price_per_kg: row.proposedPricePerKg,
        below_floor: row.belowFloor,
        quote_expires_at: row.quoteExpiresAt.toISOString(),
        hold_minutes: REQUEST_HOLD_MINUTES,
        alternatives: quote.alternatives.map((alt) => ({
          species: alt.species,
          grade: alt.grade,
          kg: alt.kg,
          price_per_kg: alt.pricePerKg,
          subtotal: alt.subtotal,
        })),
        message: quote.message,
      },
    });
  },
);
