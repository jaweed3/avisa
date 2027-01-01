import { eq, inArray, sql } from "drizzle-orm";
import type { Partner } from "../../shared/schemas";
import { toPartner } from "./mappers";
import { partners } from "../schema";
import type { Executor } from "../types";

export async function findPartners(exec: Executor): Promise<Partner[]> {
  const rows = await exec.select().from(partners);
  return rows.map(toPartner);
}

export async function findPartner(exec: Executor, id: string): Promise<Partner | null> {
  const [row] = await exec.select().from(partners).where(eq(partners.id, id));
  return row ? toPartner(row) : null;
}

/** Nomor pengirim WhatsApp -> id mitra. Dipakai inbound untuk mengenali siapa yang membalas. */
export async function findPartnerIdByPhone(exec: Executor, phone: string): Promise<string | null> {
  const [row] = await exec
    .select({ id: partners.id })
    .from(partners)
    .where(eq(partners.phone, phone));
  return row?.id ?? null;
}

/** Id mitra -> nomor WhatsApp tujuan kirim. */
export async function findPartnerPhone(exec: Executor, partnerId: string): Promise<string | null> {
  const [row] = await exec
    .select({ phone: partners.phone })
    .from(partners)
    .where(eq(partners.id, partnerId));
  return row?.phone ?? null;
}

export interface CreatePartnerInput {
  id: string;
  name: string;
  kind: string;
  capacityKg: number;
  /** String DB: "A" | "B" | "AB". */
  grades: string;
  basePrice: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
  phone: string;
}

/** Tambah mitra baru (dipakai alur undangan LPI). */
export async function insertPartner(exec: Executor, input: CreatePartnerInput): Promise<void> {
  await exec.insert(partners).values(input);
}

export interface PartnerContact {
  id: string;
  name: string;
  phone: string | null;
}

/** Kontak dasar semua mitra (atau subset id) untuk pengecekan kesiapan nomor WhatsApp. */
export async function findPartnerContacts(
  exec: Executor,
  partnerIds?: string[],
): Promise<PartnerContact[]> {
  if (partnerIds && partnerIds.length === 0) return [];
  const query = exec
    .select({ id: partners.id, name: partners.name, phone: partners.phone })
    .from(partners);
  const rows =
    partnerIds && partnerIds.length > 0
      ? await query.where(inArray(partners.id, partnerIds))
      : await query;
  return rows.map((row) => ({ id: row.id, name: row.name, phone: row.phone ?? null }));
}

export async function setPartnerPhone(
  exec: Executor,
  partnerId: string,
  phone: string | null,
): Promise<void> {
  await exec.update(partners).set({ phone }).where(eq(partners.id, partnerId));
}

/**
 * Kunci semua baris mitra sebagai mutex keputusan kapasitas.
 * Rencana, approve, dan redistribusi yang bersamaan antre di sini,
 * jadi sisa kapasitas yang dibaca tidak dipakai dua komitmen sekaligus.
 */
export async function lockPartnerRows(exec: Executor): Promise<void> {
  await exec.execute(sql`SELECT id FROM partners ORDER BY id FOR UPDATE`);
}
