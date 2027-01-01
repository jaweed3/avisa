import { and, desc, eq, gte, sql } from "drizzle-orm";
import { WA_HISTORY_LIMIT, WA_HISTORY_WINDOW_MINUTES } from "../../shared/limits";
import { inboundMessages, outbox } from "../schema";
import type { Executor } from "../types";

export interface WaTurn {
  direction: "in" | "out";
  text: string;
  at: Date;
  /** Terisi untuk pesan masuk (id baris inbound_messages). */
  inboundId?: string;
}

/**
 * Riwayat percakapan untuk konteks multi-turn: pesan masuk dari nomor ini +
 * pesan keluar ke aktor yang sama, diurutkan waktu. Dipakai supaya agent paham
 * balasan pendek seperti "ya, lanjut".
 */
export async function findWaHistory(
  exec: Executor,
  opts: {
    phone: string;
    partnerScopeId: string;
    limit?: number;
    windowMinutes?: number;
    /** Pesan masuk yang sedang diproses; jangan ikut jadi riwayat. */
    excludeInboundId?: string;
  },
): Promise<WaTurn[]> {
  const limit = opts.limit ?? WA_HISTORY_LIMIT;
  const windowMinutes = opts.windowMinutes ?? WA_HISTORY_WINDOW_MINUTES;
  const since = new Date(Date.now() - windowMinutes * 60_000);

  const inboundRows = await exec
    .select({ id: inboundMessages.id, text: inboundMessages.text, at: inboundMessages.createdAt })
    .from(inboundMessages)
    .where(and(eq(inboundMessages.fromPhone, opts.phone), gte(inboundMessages.createdAt, since)))
    .orderBy(desc(inboundMessages.createdAt))
    .limit(limit + 1);
  // Semua pesan keluar ke aktor ini (balasan agent, balasan penawaran, notifikasi)
  // ikut jadi giliran "assistant" sesuai dokumen (ARCHITECTURE: outbox aktor).
  const outboxRows = await exec
    .select({ text: outbox.text, at: outbox.createdAt })
    .from(outbox)
    .where(and(eq(outbox.partnerId, opts.partnerScopeId), gte(outbox.createdAt, since)))
    .orderBy(desc(outbox.createdAt))
    .limit(limit);

  const turns: WaTurn[] = [
    ...inboundRows
      .filter((row) => row.id !== opts.excludeInboundId)
      .map((row) => ({
        direction: "in" as const,
        text: row.text,
        at: row.at,
        inboundId: row.id,
      })),
    ...outboxRows.map((row) => ({ direction: "out" as const, text: row.text, at: row.at })),
  ];
  // Presisi DATETIME hanya sampai detik: bila seri, pesan keluar dianggap mendahului
  // balasan masuk (notifikasi dulu dikirim, baru dibalas).
  return turns
    .sort((a, b) => {
      const diff = a.at.getTime() - b.at.getTime();
      if (diff !== 0) return diff;
      if (a.direction === b.direction) return 0;
      return a.direction === "out" ? -1 : 1;
    })
    .slice(-limit);
}

/**
 * Klaim perkenalan pertama untuk nomor+peran ini. True hanya untuk pemanggil
 * pertama; pesan bersamaan berikutnya False. Pengaman terakhir tetap
 * dedupe_key outbox, jadi intro tidak dobel walau dua klaim balapan.
 */
export async function claimWaOnboarding(
  exec: Executor,
  input: { phone: string; role: string; partnerId: string | null },
): Promise<boolean> {
  const result = await exec.execute(
    sql`INSERT IGNORE INTO wa_onboardings (phone, role, partner_id) VALUES (${input.phone}, ${input.role}, ${input.partnerId})`,
  );
  const header = Array.isArray(result) ? result[0] : result;
  return Boolean(
    header &&
    typeof header === "object" &&
    "affectedRows" in header &&
    Number((header as { affectedRows: unknown }).affectedRows) > 0,
  );
}
