import { and, eq, sql } from "drizzle-orm";
import { telegramAccounts, telegramState } from "../schema";
import type { Executor } from "../types";

export type TelegramAccountRecord = typeof telegramAccounts.$inferSelect;

export async function insertTelegramAccount(
  exec: Executor,
  input: {
    id: string;
    role: string;
    partnerId: string | null;
    phone: string;
    registrationCodeHash: string;
    codeExpiresAt: Date;
  },
): Promise<void> {
  await exec.insert(telegramAccounts).values({ ...input, status: "pending_code" });
}

export async function findTelegramAccountByUserId(
  exec: Executor,
  telegramUserId: string,
): Promise<TelegramAccountRecord | null> {
  const [row] = await exec
    .select()
    .from(telegramAccounts)
    .where(eq(telegramAccounts.telegramUserId, telegramUserId));
  return row ?? null;
}

export async function findTelegramAccountByCodeHash(
  exec: Executor,
  registrationCodeHash: string,
): Promise<TelegramAccountRecord | null> {
  const [row] = await exec
    .select()
    .from(telegramAccounts)
    .where(eq(telegramAccounts.registrationCodeHash, registrationCodeHash));
  return row ?? null;
}

/** Baris kode dikunci FOR UPDATE; panggil di dalam transaksi klaim. */
export async function findTelegramAccountByCodeHashForUpdate(
  exec: Executor,
  registrationCodeHash: string,
): Promise<TelegramAccountRecord | null> {
  const [row] = await exec
    .select()
    .from(telegramAccounts)
    .where(eq(telegramAccounts.registrationCodeHash, registrationCodeHash))
    .for("update");
  return row ?? null;
}

/** Akun Telegram aktif milik satu mitra (paling lama dulu bila ada beberapa). */
export async function findActiveTelegramByPartnerId(
  exec: Executor,
  partnerId: string,
): Promise<TelegramAccountRecord[]> {
  return exec
    .select()
    .from(telegramAccounts)
    .where(and(eq(telegramAccounts.partnerId, partnerId), eq(telegramAccounts.status, "active")))
    .orderBy(telegramAccounts.createdAt, telegramAccounts.id);
}

/** Semua akun Telegram aktif berperan pelelang (tujuan broadcast notifikasi LPI). */
export async function findActiveTelegramPelelang(exec: Executor): Promise<TelegramAccountRecord[]> {
  return exec
    .select()
    .from(telegramAccounts)
    .where(and(eq(telegramAccounts.role, "pelelang"), eq(telegramAccounts.status, "active")))
    .orderBy(telegramAccounts.createdAt, telegramAccounts.id);
}

/** Id mitra yang punya akun Telegram aktif (kesiapan kirim penawaran). */
export async function findActiveTelegramPartnerIds(exec: Executor): Promise<Map<string, string>> {
  const rows = await exec
    .select({ partnerId: telegramAccounts.partnerId, phone: telegramAccounts.phone })
    .from(telegramAccounts)
    .where(and(eq(telegramAccounts.role, "mitra"), eq(telegramAccounts.status, "active")))
    .orderBy(telegramAccounts.createdAt, telegramAccounts.id);
  const byPartner = new Map<string, string>();
  for (const row of rows) {
    if (row.partnerId && !byPartner.has(row.partnerId)) byPartner.set(row.partnerId, row.phone);
  }
  return byPartner;
}

export async function listTelegramAccounts(exec: Executor): Promise<TelegramAccountRecord[]> {
  return exec
    .select()
    .from(telegramAccounts)
    .orderBy(telegramAccounts.createdAt, telegramAccounts.id);
}

export async function claimTelegramAccount(
  exec: Executor,
  input: {
    id: string;
    telegramUserId: string;
    telegramChatId: string;
    displayName: string | null;
    now: Date;
  },
): Promise<void> {
  await exec
    .update(telegramAccounts)
    .set({
      telegramUserId: input.telegramUserId,
      telegramChatId: input.telegramChatId,
      displayName: input.displayName,
      status: "active",
      codeUsedAt: input.now,
      registeredAt: input.now,
    })
    .where(eq(telegramAccounts.id, input.id));
}

/** Chat pribadi bisa berganti id; simpan yang terbaru supaya balasan tidak nyasar. */
export async function updateTelegramChatId(
  exec: Executor,
  id: string,
  telegramChatId: string,
): Promise<void> {
  await exec.update(telegramAccounts).set({ telegramChatId }).where(eq(telegramAccounts.id, id));
}

/**
 * Lepas user id dari baris lama (mis. yang sudah dicabut) supaya orang yang
 * sama bisa mendaftar ulang dengan kode baru tanpa menabrak unique index.
 */
export async function releaseTelegramUserId(exec: Executor, id: string): Promise<void> {
  await exec
    .update(telegramAccounts)
    .set({ telegramUserId: null, telegramChatId: null })
    .where(eq(telegramAccounts.id, id));
}

export async function revokeTelegramAccount(exec: Executor, id: string): Promise<void> {
  await exec.update(telegramAccounts).set({ status: "revoked" }).where(eq(telegramAccounts.id, id));
}

/** Nomor pemetaan sudah dipakai baris Telegram lain (pending maupun aktif)? */
export async function telegramPhoneTaken(exec: Executor, phone: string): Promise<boolean> {
  const [row] = await exec
    .select({ id: telegramAccounts.id })
    .from(telegramAccounts)
    .where(eq(telegramAccounts.phone, phone))
    .limit(1);
  return Boolean(row);
}

const OFFSET_KEY = "getupdates_offset";

/** Offset getUpdates terakhir yang sudah diproses; 0 bila belum pernah. */
export async function getTelegramOffset(exec: Executor): Promise<number> {
  const [row] = await exec
    .select()
    .from(telegramState)
    .where(eq(telegramState.stateKey, OFFSET_KEY));
  const value = Number(row?.stateValue ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export async function setTelegramOffset(exec: Executor, offset: number): Promise<void> {
  await exec
    .insert(telegramState)
    .values({ stateKey: OFFSET_KEY, stateValue: String(offset), updatedAt: new Date() })
    .onDuplicateKeyUpdate({
      set: { stateValue: String(offset), updatedAt: sql`NOW()` },
    });
}
