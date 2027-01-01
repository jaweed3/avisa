import { randomBytes } from "node:crypto";
import { env } from "../../config/env";
import { getDb } from "../../db/client";
import {
  findInviteByToken,
  insertInvite,
  listInvites,
  markInviteUsed,
  type InviteRecord,
} from "../../db/repo/invites";
import { findPartnerIdByPhone, findPartner, insertPartner } from "../../db/repo/partners";
import { bindUserToPartnerAsMitra } from "../../db/repo/users";
import { normalizePhone } from "../../infra/whatsapp/phone";
import type { AuthActor } from "../../lib/auth-guard";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors";
import { newId } from "../../shared/id";
import type { Partner } from "../../shared/schemas";
import { enqueueNotification } from "../notifications/service";

/** Masa berlaku link undangan sekali pakai. */
export const INVITE_TTL_DAYS = 7;

export interface CreatePartnerInviteInput {
  name: string;
  phone: string;
  email?: string;
  kind: "resto" | "pasar" | "pengolah" | "umkm";
  capacityKg: number;
  /** "A" | "B" | "AB" sesuai kolom partners.grades. */
  grades: "A" | "B" | "AB";
  basePrice: number;
  yesterdayPrice?: number;
  tengkulakPrice?: number;
}

export interface PartnerInviteResult {
  partner: Partner;
  invite: {
    id: string;
    token: string;
    url: string;
    expiresAt: Date;
    status: "valid";
  };
}

export type InviteStatus = "valid" | "used" | "expired";

export function inviteUrl(token: string): string {
  const base = env.PUBLIC_APP_URL.replace(/\/+$/, "");
  return `${base}/invite/${token}`;
}

export function inviteStatus(invite: InviteRecord, now: Date = new Date()): InviteStatus {
  if (invite.usedAt) return "used";
  if (invite.expiresAt.getTime() <= now.getTime()) return "expired";
  return "valid";
}

/** Samarkan email untuk halaman undangan publik: `rachmaaasa@gmail.com` -> `r***@gmail.com`. */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

/** Pesan WhatsApp berisi link undangan sekali pakai untuk mitra. */
function inviteMessage(partnerName: string, url: string): string {
  return (
    `Halo ${partnerName}, ini Avisa. Kamu diundang bergabung sebagai mitra. ` +
    `Buka link ini untuk verifikasi akun (sekali pakai, berlaku ${INVITE_TTL_DAYS} hari): ${url}`
  );
}

/** Nomor WhatsApp tervalidasi (setelah normalisasi); gagal -> 400 VALIDATION_ERROR field `phone`. */
function requireValidPhone(raw: string): string {
  const phone = normalizePhone(raw);
  if (phone.length < 8) {
    throw new ValidationError("Nomor WhatsApp tidak valid.", "VALIDATION_ERROR", [
      { field: "phone", message: "Nomor WhatsApp tidak valid." },
    ]);
  }
  return phone;
}

/**
 * Pakai mitra yang sudah ada bila nomor WA sama (data lamanya tidak ditimpa),
 * atau buat mitra baru dengan harga kemarin/tengkulak default = harga dasar.
 */
async function ensurePartnerForInvite(
  input: CreatePartnerInviteInput,
  phone: string,
): Promise<Partner> {
  const db = getDb();
  let partnerId = await findPartnerIdByPhone(db, phone);
  if (!partnerId) {
    partnerId = newId();
    await insertPartner(db, {
      id: partnerId,
      name: input.name,
      kind: input.kind,
      capacityKg: input.capacityKg,
      grades: input.grades,
      basePrice: input.basePrice,
      yesterdayPrice: input.yesterdayPrice ?? input.basePrice,
      tengkulakPrice: input.tengkulakPrice ?? input.basePrice,
      phone,
    });
  }
  const partner = await findPartner(db, partnerId);
  if (!partner) {
    throw new NotFoundError("Mitra tidak ditemukan setelah dibuat.", "PARTNER_NOT_FOUND");
  }
  return partner;
}

/**
 * LPI menambah mitra: buat mitra baru (atau pakai yang sudah ada dengan nomor WA sama),
 * terbitkan token undangan sekali pakai, lalu kirim link lewat WhatsApp mitra.
 */
export async function createPartnerInvite(
  actor: AuthActor,
  input: CreatePartnerInviteInput,
): Promise<PartnerInviteResult> {
  const db = getDb();
  const phone = requireValidPhone(input.phone);
  const partner = await ensurePartnerForInvite(input, phone);

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const invite = await insertInvite(db, {
    token,
    partnerId: partner.id,
    email: input.email ? input.email.trim().toLowerCase() : null,
    createdBy: actor.userId,
    expiresAt,
  });
  const url = inviteUrl(token);

  await enqueueNotification(db, {
    partnerId: partner.id,
    text: inviteMessage(partner.name, url),
    dedupeKey: `invite:${invite.id}`,
  });

  return {
    partner,
    invite: { id: invite.id, token, url, expiresAt, status: "valid" },
  };
}

export interface PublicInviteView {
  status: InviteStatus;
  partnerName: string;
  expiresAt: Date;
  emailHint: string | null;
}

/** Data undangan untuk halaman publik `/invite/:token` (tanpa data sensitif). */
export async function getPublicInvite(token: string): Promise<PublicInviteView> {
  const db = getDb();
  const invite = await findInviteByToken(db, token);
  if (!invite) throw new NotFoundError("Undangan tidak ditemukan.", "INVITE_NOT_FOUND");
  const partner = await findPartner(db, invite.partnerId);
  return {
    status: inviteStatus(invite),
    partnerName: partner?.name ?? invite.partnerId,
    expiresAt: invite.expiresAt,
    emailHint: invite.email ? maskEmail(invite.email) : null,
  };
}

export interface AcceptInviteResult {
  user: { id: string; email: string; name: string; role: "mitra"; partnerId: string };
  partner: Partner;
}

/**
 * Mitra klik undangan setelah login (Google/email): token sekali pakai menautkan
 * akun ke data mitra (`user.role = mitra`, `user.partner_id = partnerId`).
 */
export async function acceptPartnerInvite(
  token: string,
  account: AuthActor,
): Promise<AcceptInviteResult> {
  const db = getDb();
  const outcome = await db.transaction(async (tx) => {
    const invite = await findInviteByToken(tx, token, { forUpdate: true });
    if (!invite) throw new NotFoundError("Undangan tidak ditemukan.", "INVITE_NOT_FOUND");
    if (invite.usedAt) {
      throw new ConflictError("Undangan ini sudah dipakai.", "INVITE_ALREADY_USED");
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new ConflictError(
        "Undangan ini sudah kedaluwarsa. Minta link baru ke LPI kamu.",
        "INVITE_EXPIRED",
      );
    }
    if (invite.email && invite.email.toLowerCase() !== account.email.trim().toLowerCase()) {
      throw new ForbiddenError(
        "Email akun tidak cocok dengan undangan ini.",
        "INVITE_EMAIL_MISMATCH",
      );
    }
    if (account.role === "pelelang") {
      throw new ForbiddenError(
        "Akun pelelang tidak bisa menerima undangan mitra.",
        "FORBIDDEN_ROLE",
      );
    }
    if (account.partnerId && account.partnerId !== invite.partnerId) {
      throw new ConflictError("Akun ini sudah tertaut ke mitra lain.", "USER_ALREADY_BOUND");
    }
    await bindUserToPartnerAsMitra(tx, account.userId, invite.partnerId);
    await markInviteUsed(tx, invite.id, account.userId);
    const partner = await findPartner(tx, invite.partnerId);
    if (!partner) throw new NotFoundError("Mitra undangan tidak ditemukan.", "PARTNER_NOT_FOUND");
    return { partner };
  });

  return {
    user: {
      id: account.userId,
      email: account.email,
      name: account.name,
      role: "mitra",
      partnerId: outcome.partner.id,
    },
    partner: outcome.partner,
  };
}

export interface PartnerInviteListRow {
  id: string;
  partnerId: string;
  partnerName: string;
  url: string;
  status: InviteStatus;
  expiresAt: Date;
  usedAt: Date | null;
}

/** Daftar undangan untuk halaman LPI `/tpi/mitra`. */
export async function listPartnerInvites(): Promise<PartnerInviteListRow[]> {
  const rows = await listInvites(getDb());
  return rows.map(({ invite, partnerName }) => ({
    id: invite.id,
    partnerId: invite.partnerId,
    partnerName,
    url: inviteUrl(invite.token),
    status: inviteStatus(invite),
    expiresAt: invite.expiresAt,
    usedAt: invite.usedAt,
  }));
}
