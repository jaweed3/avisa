import {
  datetime,
  index,
  int,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

const id = () => varchar("id", { length: 36 }).primaryKey();
const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

export const outbox = mysqlTable(
  "outbox",
  {
    id: id(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    /**
     * Nomor tujuan spesifik (mis. balasan ke nomor pelelang yang mengirim pesan).
     * NULL = kirim ke alamat default partnerId (mitra: partners.phone, pelelang: semua WA_PELELANG_PHONE).
     */
    targetPhone: varchar("target_phone", { length: 20 }),
    /** Chat Telegram tujuan spesifik (balasan ke pengirim Telegram); NULL = alamat default partnerId. */
    targetChatId: varchar("target_chat_id", { length: 32 }),
    /** whatsapp | telegram */
    channel: varchar("channel", { length: 20 }).notNull().default("whatsapp"),
    text: text("text").notNull(),
    dedupeKey: varchar("dedupe_key", { length: 160 }).notNull().unique(),
    status: varchar("status", { length: 20 }).notNull().default("simulated"),
    attempts: int("attempts").notNull().default(0),
    sentAt: datetime("sent_at"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (table) => [index("idx_outbox_status_created").on(table.status, table.createdAt)],
);

export const inboundMessages = mysqlTable(
  "inbound_messages",
  {
    id: id(),
    waMessageId: varchar("wa_message_id", { length: 120 }).notNull(),
    fromPhone: varchar("from_phone", { length: 20 }).notNull(),
    text: text("text").notNull(),
    partnerId: varchar("partner_id", { length: 36 }),
    offerId: varchar("offer_id", { length: 36 }),
    action: varchar("action", { length: 20 }),
    /** Jenis pesan masuk (diisi router WA): offer_reply | agent | command | confirm | voice | ignored. */
    kind: varchar("kind", { length: 20 }),
    status: varchar("status", { length: 20 }).notNull().default("received"),
    error: text("error"),
    receivedAt: datetime("received_at")
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("idx_inbound_wa_message").on(table.waMessageId),
    index("idx_inbound_from_phone").on(table.fromPhone),
  ],
);
