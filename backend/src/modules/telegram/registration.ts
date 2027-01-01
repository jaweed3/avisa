import { createHash, randomBytes, randomInt } from "node:crypto";
import { getDb } from "../../db/client";
import { findPartner, findPartnerIdByPhone } from "../../db/repo/partners";
import {
  claimTelegramAccount,
  findTelegramAccountByCodeHashForUpdate,
  findTelegramAccountByUserId,
  insertTelegramAccount,
  releaseTelegramUserId,
  telegramPhoneTaken,
  type TelegramAccountRecord,
} from "../../db/repo/telegram";
import {
  findPelelangUserId,
  findUserIdByPartnerId,
  findWaAccount,
  upsertWaAccount,
} from "../../db/repo/wa";
import { isPelelangPhoneDb } from "../wa/pelelang-phones";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";

/**
 * Pendaftaran Telegram eksplisit: admin/LPI membuat kode sekali pakai untuk
 * peran tertentu, pengguna mengklaimnya lewat `/daftar KODE`. Tanpa kode
 * yang sah, akun Telegram tidak pernah menyentuh domain.
 */

export type TelegramRole = "pelelang" | "mitra";

/** Masa berlaku kode pendaftaran default: 24 jam, cukup untuk dibagikan manual. */
export const REGISTRATION_CODE_TTL_MINUTES = 24 * 60;

// Alfabet tanpa karakter ambigu (0/O, 1/I/L) supaya kode gampang diketik ulang.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

export function generateRegistrationCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

/** Samakan bentuk kode dari chat: huruf besar, buang awalan/spasi/strip. */
export function normalizeRegistrationCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^AVISA[- ]?/, "")
    .replace(/[^A-Z0-9]/g, "");
}

export function hashRegistrationCode(code: string): string {
  return createHash("sha256").update(normalizeRegistrationCode(code)).digest("hex");
}

/**
 * Nomor sintetis awalan 999 untuk aktor tanpa WhatsApp. Pipeline inbound
 * mengenali aktor dari nomor ini lewat wa_accounts, sementara partners.phone
 * tetap kosong sehingga routing proaktif tahu alamat WhatsApp tidak ada.
 */
function syntheticPhone(): string {
  const digits = randomBytes(6).toString("hex").replace(/\D/g, "").padEnd(12, "0").slice(0, 12);
  return `999${digits}`;
}

export interface CreateRegistrationCodeInput {
  role: TelegramRole;
  /** Wajib untuk mitra, harus kosong untuk pelelang. */
  partnerId?: string | null;
  /**
   * Nomor pemetaan eksplisit (mis. nomor WhatsApp asli aktor). Kosong =
   * nomor sintetis, pilihan aman untuk aktor tanpa WhatsApp.
   */
  phone?: string | null;
  ttlMinutes?: number;
  now?: Date;
}

export interface CreatedRegistrationCode {
  accountId: string;
  /** Kode asli, hanya dikembalikan sekali ini untuk dibagikan admin. */
  code: string;
  role: TelegramRole;
  partnerId: string | null;
  phone: string;
  syntheticPhone: boolean;
  expiresAt: Date;
}

export async function createRegistrationCode(
  input: CreateRegistrationCodeInput,
): Promise<CreatedRegistrationCode> {
  const db = getDb();
  const now = input.now ?? new Date();
  const partnerId = input.role === "mitra" ? (input.partnerId ?? null) : null;
  if (input.role === "mitra" && !partnerId) {
    throw new ValidationError("Kode mitra wajib menyebut partnerId.");
  }
  if (partnerId && !(await findPartner(db, partnerId))) {
    throw new NotFoundError(`Mitra ${partnerId} tidak ditemukan.`, "PARTNER_NOT_FOUND");
  }

  let phone = input.phone ? normalizePhone(input.phone) : "";
  const synthetic = !phone;
  if (phone) {
    if (phone.length < 9) {
      throw new ValidationError("Nomor pemetaan tidak valid.");
    }
    // Nomor pemetaan tidak boleh menunjuk aktor lain: pipeline akan
    // mengenali pengirim Telegram sebagai pemilik nomor itu.
    const ownerPartnerId = await findPartnerIdByPhone(db, phone);
    if (input.role === "mitra" && ownerPartnerId && ownerPartnerId !== partnerId) {
      throw new ConflictError(
        "Nomor itu sudah terdaftar sebagai nomor WhatsApp mitra lain.",
        "PHONE_ALREADY_USED",
      );
    }
    if (input.role === "mitra" && (await isPelelangPhoneDb(db, phone))) {
      throw new ConflictError(
        "Nomor itu nomor pelelang; kode mitra tidak boleh memakainya.",
        "PHONE_ALREADY_USED",
      );
    }
    if (input.role === "pelelang" && ownerPartnerId) {
      throw new ConflictError(
        "Nomor itu sudah terdaftar sebagai nomor WhatsApp mitra.",
        "PHONE_ALREADY_USED",
      );
    }
    const waAccount = await findWaAccount(db, phone);
    if (
      waAccount &&
      (waAccount.role !== input.role || (waAccount.partnerId ?? null) !== partnerId)
    ) {
      throw new ConflictError(
        "Nomor itu sudah terpetakan ke aktor WhatsApp lain.",
        "PHONE_ALREADY_USED",
      );
    }
    if (await telegramPhoneTaken(db, phone)) {
      throw new ConflictError(
        "Nomor itu sudah dipakai pemetaan Telegram lain.",
        "PHONE_ALREADY_USED",
      );
    }
  } else {
    for (let attempt = 0; attempt < 10 && !phone; attempt += 1) {
      const candidate = syntheticPhone();
      if (await telegramPhoneTaken(db, candidate)) continue;
      if (await findWaAccount(db, candidate)) continue;
      if (await findPartnerIdByPhone(db, candidate)) continue;
      phone = candidate;
    }
    if (!phone) throw new ConflictError("Gagal membuat nomor pemetaan.", "PHONE_ALREADY_USED");
  }

  const code = generateRegistrationCode();
  const expiresAt = new Date(
    now.getTime() + (input.ttlMinutes ?? REGISTRATION_CODE_TTL_MINUTES) * 60_000,
  );
  const accountId = newId();
  await insertTelegramAccount(db, {
    id: accountId,
    role: input.role,
    partnerId,
    phone,
    registrationCodeHash: hashRegistrationCode(code),
    codeExpiresAt: expiresAt,
  });
  return {
    accountId,
    code,
    role: input.role,
    partnerId,
    phone,
    syntheticPhone: synthetic,
    expiresAt,
  };
}

export type ClaimRegistrationResult =
  | { status: "claimed"; account: TelegramAccountRecord }
  | { status: "already_registered"; account: TelegramAccountRecord }
  | { status: "invalid" }
  | { status: "expired" }
  | { status: "used" };

/**
 * Klaim kode dari chat Telegram. Berhasil = pemetaan tersimpan dan nomor
 * pemetaan didaftarkan ke wa_accounts terverifikasi dengan userId yang sama
 * seperti jalur direktori WhatsApp, supaya pending YA/BATAL dan riwayat
 * aktor konsisten antar kanal.
 */
export async function claimRegistrationCode(input: {
  code: string;
  telegramUserId: string;
  telegramChatId: string;
  displayName?: string | null;
  now?: Date;
}): Promise<ClaimRegistrationResult> {
  const db = getDb();
  const now = input.now ?? new Date();
  const codeHash = hashRegistrationCode(input.code);

  return db.transaction(async (tx) => {
    const account = await findTelegramAccountByCodeHashForUpdate(tx, codeHash);
    if (!account) return { status: "invalid" as const };
    if (account.status === "active") {
      // Update berulang setelah klaim berhasil (offset belum tersimpan saat
      // proses mati) bukan kesalahan pengguna.
      return account.telegramUserId === input.telegramUserId
        ? { status: "already_registered" as const, account }
        : { status: "used" as const };
    }
    if (account.status !== "pending_code") return { status: "used" as const };
    if (!account.codeExpiresAt || account.codeExpiresAt.getTime() <= now.getTime()) {
      return { status: "expired" as const };
    }
    const existing = await findTelegramAccountByUserId(tx, input.telegramUserId);
    if (existing && existing.status === "active") {
      return { status: "already_registered" as const, account: existing };
    }
    if (existing) await releaseTelegramUserId(tx, existing.id);

    const role: TelegramRole = account.role === "pelelang" ? "pelelang" : "mitra";
    const partnerId = role === "mitra" ? account.partnerId : null;
    const userId =
      role === "pelelang"
        ? ((await findPelelangUserId(tx)) ?? "wa-pelelang")
        : partnerId
          ? ((await findUserIdByPartnerId(tx, partnerId)) ?? `wa-mitra:${partnerId}`)
          : "wa-mitra";
    await upsertWaAccount(tx, {
      phone: account.phone,
      role,
      userId,
      partnerId,
      method: "directory",
    });
    await claimTelegramAccount(tx, {
      id: account.id,
      telegramUserId: input.telegramUserId,
      telegramChatId: input.telegramChatId,
      displayName: input.displayName ?? null,
      now,
    });
    return {
      status: "claimed" as const,
      account: {
        ...account,
        telegramUserId: input.telegramUserId,
        telegramChatId: input.telegramChatId,
        displayName: input.displayName ?? null,
        status: "active",
        codeUsedAt: now,
        registeredAt: now,
      },
    };
  });
}
