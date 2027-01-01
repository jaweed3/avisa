import { datetime, index, mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

/**
 * Pemetaan eksplisit akun Telegram -> aktor Avisa. Baris dibuat admin/LPI
 * bersama kode pendaftaran sekali pakai (status `pending_code`), lalu
 * diklaim pengguna lewat `/daftar KODE` di bot (status `active`).
 * Identitas Telegram tidak pernah dipercaya otomatis tanpa kode itu.
 *
 * `phone` adalah nomor pemetaan untuk pipeline inbound yang sama dengan
 * WhatsApp: nomor asli bila admin mengisinya, atau nomor sintetis awalan
 * 999 bila aktor tidak punya WhatsApp. Nomor sintetis tidak pernah ditulis
 * ke partners.phone, jadi routing proaktif tetap tahu mitra ini tidak
 * punya alamat WhatsApp aktif.
 */
export const telegramAccounts = mysqlTable(
  "telegram_accounts",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    /** Id pengguna Telegram; NULL sampai kode diklaim. */
    telegramUserId: varchar("telegram_user_id", { length: 32 }),
    /** Chat pribadi tujuan kirim; NULL sampai kode diklaim. */
    telegramChatId: varchar("telegram_chat_id", { length: 32 }),
    role: varchar("role", { length: 20 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }),
    phone: varchar("phone", { length: 20 }).notNull(),
    /** pending_code | active | revoked */
    status: varchar("status", { length: 20 }).notNull().default("pending_code"),
    /** Hash SHA-256 kode pendaftaran; kode aslinya hanya ditampilkan sekali ke admin. */
    registrationCodeHash: varchar("registration_code_hash", { length: 64 }),
    codeExpiresAt: datetime("code_expires_at"),
    codeUsedAt: datetime("code_used_at"),
    displayName: varchar("display_name", { length: 120 }),
    registeredAt: datetime("registered_at"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("idx_telegram_user").on(table.telegramUserId),
    uniqueIndex("idx_telegram_code_hash").on(table.registrationCodeHash),
    index("idx_telegram_partner").on(table.partnerId, table.status),
    index("idx_telegram_role_status").on(table.role, table.status),
  ],
);

/** State kecil worker Telegram (offset getUpdates) supaya restart tidak memutar ulang update. */
export const telegramState = mysqlTable("telegram_state", {
  stateKey: varchar("state_key", { length: 64 }).primaryKey(),
  stateValue: varchar("state_value", { length: 255 }).notNull(),
  updatedAt: datetime("updated_at")
    .notNull()
    .$defaultFn(() => new Date()),
});
