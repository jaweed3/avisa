import {
  datetime,
  index,
  json,
  mysqlTable,
  primaryKey,
  text,
  varchar,
} from "drizzle-orm/mysql-core";

const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

/**
 * Direktori nomor WhatsApp -> akun Avisa. Satu nomor satu aktor.
 * `verification_method`: "directory" (nomor sudah ada di partners.phone / wa_accounts pelelang)
 * atau "otp" (terverifikasi lewat OTP, adapter verifikasi menyusul).
 */
export const waAccounts = mysqlTable(
  "wa_accounts",
  {
    phone: varchar("phone", { length: 20 }).primaryKey(),
    role: varchar("role", { length: 20 }).notNull(),
    userId: varchar("user_id", { length: 36 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }),
    status: varchar("status", { length: 20 }).notNull().default("verified"),
    verificationMethod: varchar("verification_method", { length: 20 })
      .notNull()
      .default("directory"),
    verifiedAt: datetime("verified_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_wa_account_user").on(table.userId),
    index("idx_wa_account_partner").on(table.partnerId),
  ],
);

/**
 * Permintaan konfirmasi manusia (aksi yang tidak boleh diputuskan agent:
 * approve alokasi, settle, catat pelunasan, batal deal, turun grade, tutup hari).
 * Dibuat lewat tool `action.request`; pengguna cukup membalas YA/BATAL di chat.
 */
export const waPendingActions = mysqlTable(
  "wa_pending_actions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    actorId: varchar("actor_id", { length: 36 }).notNull(),
    role: varchar("role", { length: 20 }).notNull(),
    kind: varchar("kind", { length: 40 }).notNull(),
    summary: varchar("summary", { length: 500 }).notNull(),
    payload: json("payload").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    result: text("result"),
    expiresAt: datetime("expires_at").notNull(),
    consumedAt: datetime("consumed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_wa_pending_actor").on(table.actorId, table.status),
    index("idx_wa_pending_expires").on(table.expiresAt),
  ],
);

/**
 * Perkenalan pertama Avisa per nomor+peran. Satu nomor bisa merangkap
 * pelelang dan mitra, jadi kuncinya pasangan (phone, role), bukan phone saja.
 * Baris ini + dedupe_key outbox membuat intro tidak terkirim dua kali.
 */
export const waOnboardings = mysqlTable(
  "wa_onboardings",
  {
    phone: varchar("phone", { length: 20 }).notNull(),
    role: varchar("role", { length: 20 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.phone, table.role] })],
);
