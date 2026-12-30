import {
  boolean,
  datetime,
  double,
  int,
  json,
  mysqlTable,
  text,
  varchar,
} from "drizzle-orm/mysql-core";

const id = () => varchar("id", { length: 36 }).primaryKey();
const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

export const partners = mysqlTable("partners", {
  id: id(),
  name: varchar("name", { length: 120 }).notNull(),
  kind: varchar("kind", { length: 20 }).notNull(),
  capacityKg: double("capacity_kg").notNull(),
  grades: varchar("grades", { length: 10 }).notNull(), // "A" | "B" | "AB"
  basePrice: int("base_price").notNull(),
  yesterdayPrice: int("yesterday_price").notNull(),
  tengkulakPrice: int("tengkulak_price").notNull(),
  /** Nomor WhatsApp E.164 tanpa tanda plus, dipakai untuk mengirim dan mengenali pengirim. */
  phone: varchar("phone", { length: 20 }),
  createdAt: createdAt(),
});

export const batches = mysqlTable("batches", {
  id: id(),
  species: varchar("species", { length: 60 }).notNull(),
  kg: double("kg").notNull(),
  grade: varchar("grade", { length: 1 }).notNull(),
  ice: varchar("ice", { length: 10 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("confirmed"),
  /** Harga minta pengepul per kg; null = pakai harga dasar mitra. */
  askPricePerKg: int("ask_price_per_kg"),
  landedAt: datetime("landed_at")
    .notNull()
    .$defaultFn(() => new Date()),
  createdAt: createdAt(),
});

export const allocations = mysqlTable("allocations", {
  id: id(),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  createdAt: createdAt(),
  approvedAt: datetime("approved_at"),
});

export const allocationLines = mysqlTable("allocation_lines", {
  id: id(),
  allocationId: varchar("allocation_id", { length: 36 }).notNull(),
  batchId: varchar("batch_id", { length: 36 }).notNull(),
  partnerId: varchar("partner_id", { length: 36 }).notNull(),
  kg: double("kg").notNull(),
  pricePerKg: int("price_per_kg").notNull(),
  yesterdayPrice: int("yesterday_price").notNull(),
  tengkulakPrice: int("tengkulak_price").notNull(),
  reason: text("reason").notNull(),
});

export const offers = mysqlTable("offers", {
  id: id(),
  allocationId: varchar("allocation_id", { length: 36 }).notNull(),
  batchId: varchar("batch_id", { length: 36 }).notNull(),
  partnerId: varchar("partner_id", { length: 36 }).notNull(),
  kg: double("kg").notNull(),
  pricePerKg: int("price_per_kg").notNull(),
  /** Hasil nego mitra yang menunggu keputusan pelelang; null kalau belum nego. */
  negotiatedPricePerKg: int("negotiated_price_per_kg"),
  negotiatedKg: double("negotiated_kg"),
  status: varchar("status", { length: 20 }).notNull().default("sent"),
  deadlineAt: datetime("deadline_at").notNull(),
  createdAt: createdAt(),
});

export const deals = mysqlTable("deals", {
  id: id(),
  offerId: varchar("offer_id", { length: 36 }).notNull(),
  batchId: varchar("batch_id", { length: 36 }).notNull(),
  partnerId: varchar("partner_id", { length: 36 }).notNull(),
  kg: double("kg").notNull(),
  actualKg: double("actual_kg"),
  pricePerKg: int("price_per_kg").notNull(),
  receivable: int("receivable").notNull(),
  paidAmount: int("paid_amount").notNull().default(0),
  status: varchar("status", { length: 20 }).notNull().default("locked"),
  createdAt: createdAt(),
});

export const events = mysqlTable("events", {
  id: id(),
  type: varchar("type", { length: 60 }).notNull(),
  entityId: varchar("entity_id", { length: 36 }).notNull(),
  payload: json("payload"),
  createdAt: createdAt(),
});

export const agentRuns = mysqlTable("agent_runs", {
  id: id(),
  goal: text("goal").notNull(),
  tasks: json("tasks"),
  status: varchar("status", { length: 20 }).notNull().default("running"),
  createdAt: createdAt(),
  finishedAt: datetime("finished_at"),
});

export const agentTrace = mysqlTable("agent_trace", {
  id: id(),
  runId: varchar("run_id", { length: 36 }).notNull(),
  /** Allocation yang dirujuk input tool, diisi saat trace dicatat. */
  allocationId: varchar("allocation_id", { length: 36 }),
  step: int("step").notNull().default(0),
  tool: varchar("tool", { length: 60 }).notNull(),
  thinking: text("thinking"),
  input: json("input"),
  output: text("output").notNull(),
  createdAt: createdAt(),
});

export const outbox = mysqlTable("outbox", {
  id: id(),
  partnerId: varchar("partner_id", { length: 36 }).notNull(),
  channel: varchar("channel", { length: 20 }).notNull().default("whatsapp"),
  text: text("text").notNull(),
  dedupeKey: varchar("dedupe_key", { length: 160 }).notNull().unique(),
  status: varchar("status", { length: 20 }).notNull().default("simulated"),
  attempts: int("attempts").notNull().default(0),
  sentAt: datetime("sent_at"),
  error: text("error"),
  createdAt: createdAt(),
});

export const partnerDemands = mysqlTable("partner_demands", {
  id: id(),
  partnerId: varchar("partner_id", { length: 36 }).notNull(),
  /** null = semua spesies. */
  species: varchar("species", { length: 60 }),
  grade: varchar("grade", { length: 1 }).notNull(),
  kgPerDay: double("kg_per_day").notNull(),
  maxPricePerKg: int("max_price_per_kg").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const inboundMessages = mysqlTable("inbound_messages", {
  id: id(),
  waMessageId: varchar("wa_message_id", { length: 120 }).notNull().unique(),
  fromPhone: varchar("from_phone", { length: 20 }).notNull(),
  text: text("text").notNull(),
  partnerId: varchar("partner_id", { length: 36 }),
  offerId: varchar("offer_id", { length: 36 }),
  action: varchar("action", { length: 20 }),
  status: varchar("status", { length: 20 }).notNull().default("received"),
  error: text("error"),
  receivedAt: datetime("received_at")
    .notNull()
    .$defaultFn(() => new Date()),
  createdAt: createdAt(),
});
