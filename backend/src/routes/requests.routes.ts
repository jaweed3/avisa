import { Elysia } from "elysia";
import { z } from "zod";
import { auditContext } from "../lib/audit";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import {
  cancelPartnerWaitlist,
  joinPartnerWaitlist,
  quotePartnerRequest,
  REQUEST_HOLD_MINUTES,
} from "../modules/requests/service";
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

const waitlistSchema = z
  .object({
    action: z.enum(["join", "cancel"]),
    species: z.string().trim().min(1).max(60).optional(),
    kg: z.number().positive().max(MAX_KG).optional(),
    grade: z.enum(["A", "B"]).optional(),
    proposed_price_per_kg: z.number().int().positive().max(MAX_MONEY).optional(),
    max_price_per_kg: z.number().int().positive().max(MAX_MONEY).optional(),
  })
  .strict()
  .refine(
    (value) => value.action === "cancel" || (value.species !== undefined && value.kg !== undefined),
    {
      message: "species dan kg wajib untuk join antrean",
    },
  );

export const requestsRoutes = new Elysia()
  .post("/partner-requests/waitlist", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["mitra"]);
    const parsed = waitlistSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        "Antrean tunggu tidak valid.",
        "VALIDATION_ERROR",
        parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      );
    }
    const ctx = auditContext(request, actor);
    const result =
      parsed.data.action === "cancel"
        ? await cancelPartnerWaitlist(actor.partnerId!, parsed.data.species, new Date(), ctx)
        : await joinPartnerWaitlist(
            actor.partnerId!,
            {
              species: parsed.data.species!,
              kg: parsed.data.kg!,
              grade: parsed.data.grade,
              proposedPricePerKg: parsed.data.proposed_price_per_kg,
              maxPricePerKg: parsed.data.max_price_per_kg,
            },
            new Date(),
            ctx,
          );
    const row = result.waitlist;
    return ok("Antrean tunggu mitra berhasil diproses.", {
      waitlist: row
        ? {
            id: row.id,
            status: row.status,
            species: row.species,
            grade: row.grade,
            requested_kg: row.requestedKg,
            remaining_kg: row.remainingKg,
            proposed_price_per_kg: row.proposedPricePerKg,
            max_price_per_kg: row.maxPricePerKg,
            expires_at: row.expiresAt.toISOString(),
            message: result.message,
          }
        : null,
      message: result.message,
    });
  })
  .post("/partner-requests/quote", async ({ request, body }) => {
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
  });
