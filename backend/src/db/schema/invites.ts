import { datetime, index, mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

const id = () => varchar("id", { length: 36 }).primaryKey();
const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

/**
 * Undangan mitra sekali pakai: LPI/pelelang menambah mitra -> link `/invite/<token>`
 * dikirim ke WhatsApp mitra. Mitra login Google lalu token dipakai untuk menautkan
 * akun (`user.role = mitra`, `user.partner_id = partnerId`).
 */
export const partnerInvites = mysqlTable(
  "partner_invites",
  {
    id: id(),
    token: varchar("token", { length: 64 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    /** Bila diisi, hanya akun dengan email ini yang boleh memakai undangan. */
    email: varchar("email", { length: 255 }),
    /** user.id pelelang pembuat undangan (audit). */
    createdBy: varchar("created_by", { length: 36 }),
    expiresAt: datetime("expires_at").notNull(),
    usedAt: datetime("used_at"),
    usedByUserId: varchar("used_by_user_id", { length: 36 }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("idx_invite_token").on(table.token),
    index("idx_invite_partner").on(table.partnerId),
  ],
);
