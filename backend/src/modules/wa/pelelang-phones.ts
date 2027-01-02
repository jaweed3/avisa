import { and, eq, notLike, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { findPartnerIdByPhone } from "../../db/repo/partners";
import { findPelelangUserId, findWaAccount, upsertWaAccount } from "../../db/repo/wa";
import { waAccounts } from "../../db/schema";
import type { Executor } from "../../db/types";
import { envPelelangPhones } from "../../infra/whatsapp/mode";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";

/**
 * Nomor WhatsApp LPI/pelelang: sumber kebenaran database (wa_accounts,
 * role pelelang, status verified), bukan env. WA_PELELANG_PHONE hanya
 * benih bootstrap: nomor di env disisipkan sekali (INSERT IGNORE) supaya
 * instalasi lama tidak terkunci, sesudah itu tambah/hapus cukup lewat
 * API atau script admin tanpa edit env dan tanpa restart. Nomor yang
 * dihapus (status revoked) tidak dihidupkan lagi oleh benih env.
 * Nomor sintetis Telegram (awalan 999) bukan alamat WhatsApp dan tidak
 * pernah ikut daftar broadcast.
 */

export async function ensurePelelangPhonesSeeded(exec: Executor): Promise<void> {
  const phones = envPelelangPhones();
  if (phones.length === 0) return;
  const userId = (await findPelelangUserId(exec)) ?? "wa-pelelang";
  for (const phone of phones) {
    await exec.execute(sql`
      INSERT IGNORE INTO wa_accounts
        (phone, role, user_id, partner_id, status, verification_method, verified_at)
      VALUES (${phone}, 'pelelang', ${userId}, NULL, 'verified', 'directory', NOW())
    `);
  }
}

/** Semua nomor WhatsApp LPI aktif dari database, urut pendaftaran. */
export async function listPelelangPhones(exec: Executor = getDb()): Promise<string[]> {
  await ensurePelelangPhonesSeeded(exec);
  const rows = await exec
    .select({ phone: waAccounts.phone })
    .from(waAccounts)
    .where(
      and(
        eq(waAccounts.role, "pelelang"),
        eq(waAccounts.status, "verified"),
        notLike(waAccounts.phone, "999%"),
      ),
    )
    .orderBy(waAccounts.createdAt, waAccounts.phone);
  return rows.map((row) => row.phone);
}

/** Apakah nomor ini nomor WhatsApp LPI aktif menurut database. */
export async function isPelelangPhoneDb(exec: Executor, phoneRaw: string): Promise<boolean> {
  const phone = normalizePhone(phoneRaw);
  if (!phone || phone.startsWith("999")) return false;
  await ensurePelelangPhonesSeeded(exec);
  const account = await findWaAccount(exec, phone);
  return account?.role === "pelelang" && account.status === "verified";
}

/** Tambah nomor LPI ke database. Langsung aktif tanpa restart. */
export async function addPelelangPhone(phoneRaw: string): Promise<string[]> {
  const phone = normalizePhone(phoneRaw);
  if (!phone || phone.length < 9 || phone.startsWith("999")) {
    throw new ValidationError("Nomor WhatsApp LPI tidak valid.");
  }
  const db = getDb();
  if (await findPartnerIdByPhone(db, phone)) {
    throw new ConflictError(
      "Nomor itu sudah terdaftar sebagai nomor WhatsApp mitra.",
      "PHONE_ALREADY_USED",
    );
  }
  const existing = await findWaAccount(db, phone);
  if (existing && existing.role !== "pelelang") {
    throw new ConflictError(
      "Nomor itu sudah terpetakan ke aktor WhatsApp lain.",
      "PHONE_ALREADY_USED",
    );
  }
  const userId = (await findPelelangUserId(db)) ?? "wa-pelelang";
  await upsertWaAccount(db, {
    phone,
    role: "pelelang",
    userId,
    partnerId: null,
    method: "directory",
  });
  return listPelelangPhones(db);
}

/**
 * Hapus nomor LPI dari database (status revoked, benih env tidak
 * menghidupkannya lagi). Nomor LPI terakhir tidak boleh dihapus lewat
 * jalur ini supaya tidak terkunci dari bot sendiri.
 */
export async function removePelelangPhone(phoneRaw: string): Promise<string[]> {
  const phone = normalizePhone(phoneRaw);
  const db = getDb();
  const current = await listPelelangPhones(db);
  if (!current.includes(phone)) {
    throw new NotFoundError("Nomor itu bukan nomor LPI aktif.", "PELELANG_PHONE_NOT_FOUND");
  }
  if (current.length <= 1) {
    throw new ConflictError(
      "Ini nomor LPI terakhir; tambah nomor pengganti dulu sebelum menghapus.",
      "LAST_PELELANG_PHONE",
    );
  }
  await db
    .update(waAccounts)
    .set({ status: "revoked", verifiedAt: null })
    .where(eq(waAccounts.phone, phone));
  return listPelelangPhones(db);
}
