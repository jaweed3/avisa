import { findPartnerContacts, type PartnerContact } from "../../db/repo/partners";
import { findActiveTelegramPartnerIds } from "../../db/repo/telegram";
import { findNonVerifiedWaPhones } from "../../db/repo/wa";
import { telegramEnabled } from "../../infra/telegram/config";
import type { Executor } from "../../db/types";
import { waMode } from "../../infra/whatsapp/mode";
import { normalizePhone } from "../../infra/whatsapp/phone";
import { ConflictError } from "../../shared/errors";

/** Alasan nomor WhatsApp mitra belum bisa dikirimi penawaran. */
export type PartnerWaIssue = "PARTNER_WA_MISSING" | "PARTNER_WA_UNVERIFIED";

export interface PartnerWaReady {
  partnerId: string;
  partnerName: string;
  ready: true;
  /** Nomor ternormalisasi (62...). */
  phone: string;
}

export interface PartnerWaBlocked {
  partnerId: string;
  partnerName: string;
  ready: false;
  phone: string | null;
  issue: PartnerWaIssue;
}

export type PartnerWaReadiness = PartnerWaReady | PartnerWaBlocked;

const ISSUE_LABEL: Record<PartnerWaIssue, string> = {
  PARTNER_WA_MISSING: "nomor WhatsApp belum terdaftar",
  PARTNER_WA_UNVERIFIED: "nomor WhatsApp belum terverifikasi",
};

function blocked(
  partnerId: string,
  partnerName: string,
  phone: string | null,
  issue: PartnerWaIssue,
): PartnerWaBlocked {
  return { partnerId, partnerName, ready: false, phone, issue };
}

/**
 * Nilai kesiapan satu kontak:
 * - `partners.phone` harus ada dan bisa dinormalisasi (selain itu `PARTNER_WA_MISSING`),
 *   kecuali mitra terdaftar Telegram aktif saat kanal Telegram hidup: penawaran
 *   diarahkan ke Telegram, jadi mitra tanpa WhatsApp tetap siap;
 * - nomor yang ada di `wa_accounts` berstatus selain `verified` dianggap belum siap
 *   (`PARTNER_WA_UNVERIFIED`). Nomor tanpa baris `wa_accounts` tetap dianggap siap karena
 *   verifikasi direktori terjadi saat pesan masuk pertama.
 */
function assessContact(
  contact: PartnerContact,
  nonVerifiedPhones: Set<string>,
  telegramPhones: Map<string, string>,
): PartnerWaReadiness {
  const phone = contact.phone ? normalizePhone(contact.phone) : "";
  if (!phone) {
    const telegramPhone = telegramPhones.get(contact.id);
    if (telegramPhone) {
      return {
        partnerId: contact.id,
        partnerName: contact.name,
        ready: true,
        phone: telegramPhone,
      };
    }
    return blocked(contact.id, contact.name, null, "PARTNER_WA_MISSING");
  }
  if (nonVerifiedPhones.has(phone)) {
    return blocked(contact.id, contact.name, phone, "PARTNER_WA_UNVERIFIED");
  }
  return { partnerId: contact.id, partnerName: contact.name, ready: true, phone };
}

/** Kesiapan nomor semua mitra (atau subset id) dalam dua query, tanpa N+1. */
async function loadWaReadiness(
  exec: Executor,
  partnerIds?: string[],
): Promise<PartnerWaReadiness[]> {
  const [contacts, nonVerifiedPhones, telegramPhones] = await Promise.all([
    findPartnerContacts(exec, partnerIds),
    findNonVerifiedWaPhones(exec),
    telegramEnabled()
      ? findActiveTelegramPartnerIds(exec)
      : Promise.resolve(new Map<string, string>()),
  ]);
  return contacts.map((contact) => assessContact(contact, nonVerifiedPhones, telegramPhones));
}

/** Semua mitra yang nomornya belum siap dikirimi penawaran (kosong di mode simulated). */
export async function unreadyPartnerIds(exec: Executor): Promise<Set<string>> {
  if (waMode() !== "baileys") return new Set();
  const rows = await loadWaReadiness(exec);
  return new Set(rows.filter((row) => !row.ready).map((row) => row.partnerId));
}

/**
 * Guardrail pengiriman penawaran: di mode `baileys` penawaran hanya boleh terbit untuk
 * mitra yang nomor WhatsApp-nya ada dan terverifikasi. Gagal = ConflictError eksplisit
 * (`409 PARTNER_WA_MISSING` / `PARTNER_WA_UNVERIFIED`) dengan daftar nama mitra, bukan
 * offer berstatus `sent` yang pesannya gagal permanen tanpa ada yang tahu.
 * Di mode `simulated` (dev/demo/test) nomor tidak diperlukan sehingga pengecekan dilewati.
 */
export async function assertPartnersWaReady(exec: Executor, partnerIds: string[]): Promise<void> {
  if (waMode() !== "baileys") return;
  const uniqueIds = [...new Set(partnerIds)];
  if (uniqueIds.length === 0) return;
  const rows = await loadWaReadiness(exec, uniqueIds);
  const readinessById = new Map(rows.map((row) => [row.partnerId, row]));
  const problems = uniqueIds
    .map((id) => readinessById.get(id) ?? blocked(id, id, null, "PARTNER_WA_MISSING"))
    .filter((row): row is PartnerWaBlocked => !row.ready);
  if (problems.length === 0) return;

  const detail = problems
    .map((problem) => `${problem.partnerName} (${ISSUE_LABEL[problem.issue]})`)
    .join(", ");
  // Kode mesin dipilih dengan urutan tetap supaya hasil tidak bergantung urutan baris alokasi:
  // nomor yang belum ada lebih mendasar daripada nomor yang belum terverifikasi.
  const code = problems.some((problem) => problem.issue === "PARTNER_WA_MISSING")
    ? "PARTNER_WA_MISSING"
    : "PARTNER_WA_UNVERIFIED";
  throw new ConflictError(
    `Penawaran tidak diterbitkan karena nomor WhatsApp mitra belum siap: ${detail}. ` +
      "Lengkapi nomor WhatsApp mitra lewat PATCH /api/partners/:id (pelelang), minta mitra " +
      "menyimpannya lewat Pengaturan Portal Mitra (PATCH /api/partners/me), atau daftarkan " +
      "Telegram mitra lewat scripts/telegram-code.ts, lalu ulangi.",
    code,
  );
}
