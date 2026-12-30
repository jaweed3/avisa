import { z } from "zod";

/** Status inti (ARCHITECTURE.md). Satu definisi, dipakai mapper DB dan state machine. */
export const offerStatusSchema = z.enum(["sent", "accepted", "rejected", "negotiating", "expired"]);
export type OfferStatus = z.infer<typeof offerStatusSchema>;

export const dealStatusSchema = z.enum(["locked", "settled", "cancelled"]);
export type DealStatus = z.infer<typeof dealStatusSchema>;

export const allocationStatusSchema = z.enum(["draft", "approved", "done"]);
export type AllocationStatus = z.infer<typeof allocationStatusSchema>;

export const batchStatusSchema = z.enum(["draft", "confirmed", "allocated", "expired"]);
export type BatchStatus = z.infer<typeof batchStatusSchema>;

export const outboxStatusSchema = z.enum(["simulated", "pending", "sent", "failed"]);
export type OutboxStatus = z.infer<typeof outboxStatusSchema>;

export const inboundStatusSchema = z.enum(["received", "handled", "ignored", "failed"]);
export type InboundStatus = z.infer<typeof inboundStatusSchema>;
