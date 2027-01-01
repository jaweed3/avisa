import { eq } from "drizzle-orm";
import { getDb } from "../../src/db/client";
import { migrate } from "../../src/db/migrate";
import { partners } from "../../src/db/schema";
import { SEED_PARTNERS, seedPartners } from "../../src/db/seed";
import { resetRateLimits } from "../../src/lib/rate-limit";

/**
 * Superset tabel domain yang dikosongkan antar test. Satu sumber supaya daftar
 * tidak drift antar file test (tabel baru WA/tutup hari ikut terhapus otomatis).
 */
export const DOMAIN_TABLES = [
  "idempotency_keys",
  "agent_trace",
  "agent_runs",
  "inbound_messages",
  "outbox",
  "events",
  "partner_request_lines",
  "partner_waitlist",
  "partner_demands",
  "partner_requests",
  "critical_batch_alerts",
  "deals",
  "offers",
  "allocation_lines",
  "allocations",
  "batches",
  "day_closings",
  "wa_accounts",
  "wa_onboardings",
  "wa_pending_actions",
  "partner_invites",
  "telegram_accounts",
  "telegram_state",
] as const;

export interface ResetDbOptions {
  /** Kosongkan antrean rate limit in-memory. */
  resetRate?: boolean;
  /** Kembalikan kapasitas/nomor mitra demo ke nilai seed awal. */
  reseedPartners?: boolean;
}

/** Hapus isi tabel domain (default seluruh superset DOMAIN_TABLES). */
export async function wipeDomainTables(tables: readonly string[] = DOMAIN_TABLES): Promise<void> {
  const db = getDb();
  for (const table of tables) await db.execute(`DELETE FROM ${table}` as never);
}

/** Reset standar antar test: migrate, seed mitra, kosongkan tabel domain. */
export async function resetTestDb(options: ResetDbOptions = {}): Promise<void> {
  await migrate();
  if (options.resetRate) resetRateLimits();
  await wipeDomainTables();
  await seedPartners();
  // Selalu kembalikan mitra seed: test lain boleh mengubah kapasitas/harga,
  // dan perubahan itu tidak boleh bocor ke file test berikutnya.
  if (options.reseedPartners !== false) {
    const db = getDb();
    for (const partner of SEED_PARTNERS) {
      await db
        .update(partners)
        .set({ ...partner, phone: null })
        .where(eq(partners.id, partner.id));
    }
  }
}
