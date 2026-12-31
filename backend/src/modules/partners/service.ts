import { getDb } from "../../db/client";
import {
  findPartner,
  findPartnerIdByPhone,
  findPartnerPhone,
  findPartners,
  setPartnerPhone,
} from "../../db/repo/partners";
import { ConflictError, NotFoundError } from "../../shared/errors";
import type { Partner } from "../../shared/schemas";

export interface PartnerProfile {
  partner: Partner;
  phone: string | null;
}

export async function listPartners(): Promise<Partner[]> {
  return findPartners(getDb());
}

export async function getPartnerProfile(partnerId: string): Promise<PartnerProfile> {
  const db = getDb();
  const [partner, phone] = await Promise.all([
    findPartner(db, partnerId),
    findPartnerPhone(db, partnerId),
  ]);
  if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
  return { partner, phone };
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { code?: unknown; errno?: unknown; cause?: unknown };
  if (candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062) return true;
  return isDuplicateKeyError(candidate.cause);
}

export async function updatePartnerPhone(
  partnerId: string,
  phone: string | null,
): Promise<PartnerProfile> {
  const db = getDb();
  const partner = await findPartner(db, partnerId);
  if (!partner) throw new NotFoundError("Mitra tidak ditemukan.", "PARTNER_NOT_FOUND");
  if (phone !== null) {
    const ownerId = await findPartnerIdByPhone(db, phone);
    if (ownerId && ownerId !== partnerId) {
      throw new ConflictError("Nomor WhatsApp sudah digunakan mitra lain.", "PHONE_ALREADY_USED");
    }
  }
  try {
    await setPartnerPhone(db, partnerId, phone);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ConflictError("Nomor WhatsApp sudah digunakan mitra lain.", "PHONE_ALREADY_USED");
    }
    throw err;
  }
  return { partner, phone };
}
