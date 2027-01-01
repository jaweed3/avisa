import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  datetime,
  double,
  index,
  int,
  json,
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

export const partners = mysqlTable(
  "partners",
  {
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
  },
  (table) => [
    uniqueIndex("idx_partner_phone").on(table.phone),
    check("chk_partner_capacity", sql`${table.capacityKg} >= 0`),
    check(
      "chk_partner_prices",
      sql`${table.basePrice} >= 0 AND ${table.yesterdayPrice} >= 0 AND ${table.tengkulakPrice} >= 0`,
    ),
  ],
);

export const partnerDemands = mysqlTable(
  "partner_demands",
  {
    id: id(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    /** null = semua spesies. */
    species: varchar("species", { length: 60 }),
    grade: varchar("grade", { length: 1 }).notNull(),
    kgPerDay: double("kg_per_day").notNull(),
    maxPricePerKg: int("max_price_per_kg").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("idx_demand_partner").on(table.partnerId, table.species, table.grade),
    check("chk_demand_amounts", sql`${table.kgPerDay} >= 0 AND ${table.maxPricePerKg} >= 0`),
  ],
);

export const batches = mysqlTable(
  "batches",
  {
    id: id(),
    species: varchar("species", { length: 60 }).notNull(),
    kg: double("kg").notNull(),
    grade: varchar("grade", { length: 1 }).notNull(),
    ice: varchar("ice", { length: 10 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("confirmed"),
    /** Harga minta pengepul per kg; null = pakai harga dasar mitra. */
    askPricePerKg: int("ask_price_per_kg"),
    /** Batch terikat ke satu mitra (utang/langganan): tidak boleh dialokasikan bebas. */
    boundPartnerId: varchar("bound_partner_id", { length: 36 }),
    boundReason: varchar("bound_reason", { length: 20 }),
    /** Asal kapal/dermaga, catatan kondisi fisik, dan array path proxy foto backend. */
    originLabel: varchar("origin_label", { length: 160 }),
    conditionNote: text("condition_note"),
    photos: json("photos").$type<string[]>(),
    landedAt: datetime("landed_at")
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: createdAt(),
  },
  (table) => [check("chk_batch_kg", sql`${table.kg} > 0`)],
);

/**
 * Permintaan ikan dari mitra lewat chat. `quoted` belum menahan stok,
 * `hold` menahan stok menunggu keputusan pelelang, lalu approved/rejected/expired.
 */
export const partnerRequests = mysqlTable(
  "partner_requests",
  {
    id: id(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    species: varchar("species", { length: 60 }).notNull(),
    grade: varchar("grade", { length: 1 }).notNull(),
    requestedKg: double("requested_kg").notNull(),
    fulfilledKg: double("fulfilled_kg").notNull().default(0),
    pricePerKg: int("price_per_kg").notNull().default(0),
    subtotal: int("subtotal").notNull().default(0),
    proposedPricePerKg: int("proposed_price_per_kg"),
    belowFloor: boolean("below_floor").notNull().default(false),
    status: varchar("status", { length: 20 }).notNull().default("quoted"),
    /** direct | waitlist_full | waitlist_partial. */
    source: varchar("source", { length: 20 }).notNull().default("direct"),
    waitlistId: varchar("waitlist_id", { length: 36 }),
    quoteExpiresAt: datetime("quote_expires_at").notNull(),
    holdExpiresAt: datetime("hold_expires_at"),
    decidedAt: datetime("decided_at"),
    createdAt: createdAt(),
    updatedAt: datetime("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("idx_request_partner_status").on(table.partnerId, table.status),
    index("idx_request_hold_expires").on(table.holdExpiresAt),
    check(
      "chk_request_amounts",
      sql`${table.requestedKg} > 0 AND ${table.fulfilledKg} >= 0 AND ${table.fulfilledKg} <= ${table.requestedKg} AND ${table.pricePerKg} >= 0 AND ${table.subtotal} >= 0`,
    ),
  ],
);

export const partnerRequestLines = mysqlTable(
  "partner_request_lines",
  {
    id: id(),
    requestId: varchar("request_id", { length: 36 }).notNull(),
    batchId: varchar("batch_id", { length: 36 }).notNull(),
    kg: double("kg").notNull(),
    pricePerKg: int("price_per_kg").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_request_line_request").on(table.requestId),
    index("idx_request_line_batch").on(table.batchId),
    uniqueIndex("idx_request_line_unique_batch").on(table.requestId, table.batchId),
    check("chk_request_line_amounts", sql`${table.kg} > 0 AND ${table.pricePerKg} >= 0`),
  ],
);

/**
 * Antrean tunggu mitra untuk hari operasional yang sama. `waiting` belum
 * menahan stok, `matched` sedang ditawarkan atau ditahan lewat partner_requests,
 * lalu fulfilled/cancelled/expired. remaining_kg berkurang hanya sesudah deal
 * sebagian disetujui pelelang.
 */
export const partnerWaitlist = mysqlTable(
  "partner_waitlist",
  {
    id: id(),
    /** Urutan antrean yang stabil, created_at detik saja tidak cukup adil. */
    seq: int("seq").autoincrement().notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    species: varchar("species", { length: 60 }).notNull(),
    grade: varchar("grade", { length: 1 }),
    requestedKg: double("requested_kg").notNull(),
    remainingKg: double("remaining_kg").notNull(),
    proposedPricePerKg: int("proposed_price_per_kg"),
    maxPricePerKg: int("max_price_per_kg"),
    status: varchar("status", { length: 20 }).notNull().default("waiting"),
    matchedRequestId: varchar("matched_request_id", { length: 36 }),
    lastStockSignature: varchar("last_stock_signature", { length: 500 }),
    notBefore: datetime("not_before"),
    expiresAt: datetime("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: datetime("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("idx_waitlist_seq").on(table.seq),
    index("idx_waitlist_status_created").on(table.status, table.seq),
    index("idx_waitlist_partner_status").on(table.partnerId, table.status),
    index("idx_waitlist_expires").on(table.expiresAt),
    check(
      "chk_waitlist_amounts",
      sql`${table.requestedKg} > 0 AND ${table.remainingKg} >= 0 AND ${table.remainingKg} <= ${table.requestedKg}`,
    ),
  ],
);

/**
 * Peringatan inisiatif batch kritis: pilihan penyelamatan yang menunggu
 * keputusan pelelang. Alert tidak menahan stok; YA pelelang baru menerbitkan
 * penawaran ke mitra pilihan, TIDAK menutup kondisi yang sama tanpa spam.
 */
export const criticalBatchAlerts = mysqlTable(
  "critical_batch_alerts",
  {
    id: id(),
    batchId: varchar("batch_id", { length: 36 }).notNull(),
    /** Tanda kondisi persis: batch, sisa kg, mitra, kg, harga, turun grade. */
    signature: varchar("signature", { length: 500 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    waitlistId: varchar("waitlist_id", { length: 36 }),
    freeKg: double("free_kg").notNull(),
    kg: double("kg").notNull(),
    pricePerKg: int("price_per_kg").notNull(),
    subtotal: int("subtotal").notNull(),
    downgrade: boolean("downgrade").notNull().default(false),
    belowFloor: boolean("below_floor").notNull().default(false),
    remainingMinutes: int("remaining_minutes").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    pendingId: varchar("pending_id", { length: 36 }),
    offerId: varchar("offer_id", { length: 36 }),
    expiresAt: datetime("expires_at").notNull(),
    decidedAt: datetime("decided_at"),
    createdAt: createdAt(),
    updatedAt: datetime("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("idx_critical_alert_batch").on(table.batchId, table.createdAt),
    index("idx_critical_alert_status").on(table.status, table.expiresAt),
    index("idx_critical_alert_signature").on(table.signature),
    check(
      "chk_critical_alert_amounts",
      sql`${table.freeKg} >= 0 AND ${table.kg} > 0 AND ${table.pricePerKg} >= 0 AND ${table.subtotal} >= 0`,
    ),
  ],
);

export const allocations = mysqlTable("allocations", {
  id: id(),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  createdAt: createdAt(),
  approvedAt: datetime("approved_at"),
});

export const allocationLines = mysqlTable(
  "allocation_lines",
  {
    id: id(),
    allocationId: varchar("allocation_id", { length: 36 }).notNull(),
    batchId: varchar("batch_id", { length: 36 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    kg: double("kg").notNull(),
    pricePerKg: int("price_per_kg").notNull(),
    yesterdayPrice: int("yesterday_price").notNull(),
    tengkulakPrice: int("tengkulak_price").notNull(),
    reason: text("reason").notNull(),
  },
  (table) => [
    index("idx_line_alloc").on(table.allocationId),
    uniqueIndex("idx_line_unique_batch_partner").on(
      table.allocationId,
      table.batchId,
      table.partnerId,
    ),
    check("chk_line_amounts", sql`${table.kg} > 0 AND ${table.pricePerKg} >= 0`),
  ],
);

export const offers = mysqlTable(
  "offers",
  {
    id: id(),
    allocationId: varchar("allocation_id", { length: 36 }).notNull(),
    batchId: varchar("batch_id", { length: 36 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    kg: double("kg").notNull(),
    pricePerKg: int("price_per_kg").notNull(),
    /** Hasil nego mitra yang menunggu keputusan pelelang; null kalau belum nego. */
    negotiatedPricePerKg: int("negotiated_price_per_kg"),
    negotiatedKg: double("negotiated_kg"),
    /** Offer pengganti bila offer ini ditolak/kedaluwarsa lalu dialihkan (anti double-redistribute). */
    redistributedOfferId: varchar("redistributed_offer_id", { length: 36 }),
    status: varchar("status", { length: 20 }).notNull().default("sent"),
    deadlineAt: datetime("deadline_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_offer_partner").on(table.partnerId),
    index("idx_offer_status").on(table.status),
    index("idx_offer_deadline").on(table.deadlineAt),
    check("chk_offer_amounts", sql`${table.kg} > 0 AND ${table.pricePerKg} >= 0`),
  ],
);

/**
 * Penutupan hari operasional: satu baris per tanggal Asia/Jakarta, berisi
 * snapshot laporan yang sudah dibekukan. Tanggal yang sudah ditutup tidak bisa
 * ditutup lagi dan laporannya tidak berubah walau data sesudahnya bertambah.
 */
export const dayClosings = mysqlTable("day_closings", {
  businessDate: varchar("business_date", { length: 10 }).primaryKey(),
  report: json("report").notNull(),
  closedBy: varchar("closed_by", { length: 36 }),
  closedAt: datetime("closed_at").notNull(),
  createdAt: datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

export const deals = mysqlTable(
  "deals",
  {
    id: id(),
    offerId: varchar("offer_id", { length: 36 }).notNull(),
    batchId: varchar("batch_id", { length: 36 }).notNull(),
    partnerId: varchar("partner_id", { length: 36 }).notNull(),
    kg: double("kg").notNull(),
    actualKg: double("actual_kg"),
    pricePerKg: int("price_per_kg").notNull(),
    receivable: int("receivable").notNull(),
    paidAmount: int("paid_amount").notNull().default(0),
    /** Kode tiket bukti hak ambil unik (contoh: AVS-4M9K). */
    ticketCode: varchar("ticket_code", { length: 16 }),
    pickupLocation: varchar("pickup_location", { length: 160 }),
    pickupDeadlineAt: datetime("pickup_deadline_at"),
    status: varchar("status", { length: 20 }).notNull().default("locked"),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_deal_batch").on(table.batchId),
    uniqueIndex("idx_deal_ticket_code").on(table.ticketCode),
    uniqueIndex("idx_deal_offer_unique").on(table.offerId),
    check(
      "chk_deal_amounts",
      sql`${table.kg} > 0 AND (${table.actualKg} IS NULL OR ${table.actualKg} > 0) AND ${table.pricePerKg} >= 0 AND ${table.receivable} >= 0 AND ${table.paidAmount} >= 0`,
    ),
  ],
);
