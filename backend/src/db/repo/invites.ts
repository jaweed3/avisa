import { desc, eq } from "drizzle-orm";
import { newId } from "../../shared/id";
import { partnerInvites, partners } from "../schema";
import type { Executor } from "../types";

export interface InviteRecord {
  id: string;
  token: string;
  partnerId: string;
  email: string | null;
  createdBy: string | null;
  expiresAt: Date;
  usedAt: Date | null;
  usedByUserId: string | null;
  createdAt: Date;
}

export interface InviteWithPartnerName {
  invite: InviteRecord;
  partnerName: string;
}

function toInvite(row: typeof partnerInvites.$inferSelect): InviteRecord {
  return {
    id: row.id,
    token: row.token,
    partnerId: row.partnerId,
    email: row.email ?? null,
    createdBy: row.createdBy ?? null,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt ?? null,
    usedByUserId: row.usedByUserId ?? null,
    createdAt: row.createdAt,
  };
}

export interface InsertInviteInput {
  token: string;
  partnerId: string;
  email: string | null;
  createdBy: string | null;
  expiresAt: Date;
}

export async function insertInvite(
  exec: Executor,
  input: InsertInviteInput,
): Promise<InviteRecord> {
  const createdAt = new Date();
  const id = newId();
  await exec.insert(partnerInvites).values({
    id,
    token: input.token,
    partnerId: input.partnerId,
    email: input.email,
    createdBy: input.createdBy,
    expiresAt: input.expiresAt,
    createdAt,
  });
  return {
    id,
    token: input.token,
    partnerId: input.partnerId,
    email: input.email,
    createdBy: input.createdBy,
    expiresAt: input.expiresAt,
    usedAt: null,
    usedByUserId: null,
    createdAt,
  };
}

export async function findInviteByToken(
  exec: Executor,
  token: string,
  options: { forUpdate?: boolean } = {},
): Promise<InviteRecord | null> {
  const query = exec.select().from(partnerInvites).where(eq(partnerInvites.token, token));
  const rows = options.forUpdate ? await query.for("update") : await query;
  const [row] = rows;
  return row ? toInvite(row) : null;
}

export async function markInviteUsed(
  exec: Executor,
  inviteId: string,
  userId: string,
  usedAt: Date = new Date(),
): Promise<void> {
  await exec
    .update(partnerInvites)
    .set({ usedAt, usedByUserId: userId })
    .where(eq(partnerInvites.id, inviteId));
}

/**
 * Semua undangan + nama mitranya, terbaru dulu.
 * Nama mitra diambil lewat dua query terpisah (bukan JOIN) supaya tidak bergantung
 * pada kesamaan collation antar tabel di database lama (MySQL 8 vs MariaDB).
 */
export async function listInvites(exec: Executor): Promise<InviteWithPartnerName[]> {
  const inviteRows = await exec
    .select()
    .from(partnerInvites)
    .orderBy(desc(partnerInvites.createdAt));
  const partnerRows = await exec.select({ id: partners.id, name: partners.name }).from(partners);
  const nameById = new Map(partnerRows.map((row) => [row.id, row.name]));
  return inviteRows.map((row) => ({
    invite: toInvite(row),
    partnerName: nameById.get(row.partnerId) ?? row.partnerId,
  }));
}
