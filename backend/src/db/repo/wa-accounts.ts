import { eq, ne } from "drizzle-orm";
import { user, waAccounts, waPendingActions } from "../schema";
import type { Executor } from "../types";

export interface WaAccountRecord {
  phone: string;
  role: string;
  userId: string;
  partnerId: string | null;
  status: string;
  verificationMethod: string;
  verifiedAt: Date | null;
}

export type WaVerificationMethod = "directory" | "otp";

function toWaAccount(row: typeof waAccounts.$inferSelect): WaAccountRecord {
  return {
    phone: row.phone,
    role: row.role,
    userId: row.userId,
    partnerId: row.partnerId ?? null,
    status: row.status,
    verificationMethod: row.verificationMethod,
    verifiedAt: row.verifiedAt ?? null,
  };
}

export async function findWaAccount(
  exec: Executor,
  phone: string,
): Promise<WaAccountRecord | null> {
  const [row] = await exec.select().from(waAccounts).where(eq(waAccounts.phone, phone));
  return row ? toWaAccount(row) : null;
}

/** Daftarkan/segarkan nomor terverifikasi. Idempoten per nomor. */
export async function upsertWaAccount(
  exec: Executor,
  input: {
    phone: string;
    role: string;
    userId: string;
    partnerId: string | null;
    method: WaVerificationMethod;
    status?: "verified" | "pending";
  },
): Promise<void> {
  await exec
    .insert(waAccounts)
    .values({
      phone: input.phone,
      role: input.role,
      userId: input.userId,
      partnerId: input.partnerId,
      status: input.status ?? "verified",
      verificationMethod: input.method,
      verifiedAt: input.status === "pending" ? null : new Date(),
    })
    .onDuplicateKeyUpdate({
      set: {
        role: input.role,
        userId: input.userId,
        partnerId: input.partnerId,
        status: input.status ?? "verified",
        verificationMethod: input.method,
        verifiedAt: input.status === "pending" ? null : new Date(),
      },
    });
}
/** Nomor yang tercatat di wa_accounts tetapi belum terverifikasi (status selain `verified`). */
export async function findNonVerifiedWaPhones(exec: Executor): Promise<Set<string>> {
  const rows = await exec
    .select({ phone: waAccounts.phone })
    .from(waAccounts)
    .where(ne(waAccounts.status, "verified"));
  return new Set(rows.map((row) => row.phone));
}

/** Akun Better Auth milik mitra (untuk identitas aktor saat wa_accounts belum ada). */
export async function findUserIdByPartnerId(
  exec: Executor,
  partnerId: string,
): Promise<string | null> {
  const [row] = await exec
    .select({ id: user.id })
    .from(user)
    .where(eq(user.partnerId, partnerId))
    .limit(1);
  return row?.id ?? null;
}

/** Akun pelelang pertama (untuk identitas aktor WA pelelang). */
export async function findPelelangUserId(exec: Executor): Promise<string | null> {
  const [row] = await exec
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, "pelelang"))
    .orderBy(user.createdAt, user.id)
    .limit(1);
  return row?.id ?? null;
}

export type PendingRow = typeof waPendingActions.$inferSelect;
