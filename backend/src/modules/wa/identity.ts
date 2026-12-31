import { getDb } from "../../db/client";
import { findPartnerIdByPhone, findPartner } from "../../db/repo/partners";
import {
  findPelelangUserId,
  findUserIdByPartnerId,
  findWaAccount,
  upsertWaAccount,
} from "../../db/repo/wa";
import type { AuthActor, UserRole } from "../../lib/auth-guard";
import { PELELANG_ID, pelelangPhone } from "../../infra/whatsapp/mode";
import { normalizePhone } from "../../infra/whatsapp/phone";
import {
  directoryPhoneVerifier,
  type PhoneCandidate,
  type PhoneVerificationPort,
} from "./verification";

export interface ResolvedWaActor {
  actor: AuthActor;
  /** Id untuk outbox & riwayat percakapan: partnerId mitra atau PELELANG_ID. */
  partnerScopeId: string;
  /** Asal pemetaan nomor: direktori wa_accounts atau data resmi (partners/env). */
  source: "wa_accounts" | "directory";
  verificationMethod: string;
  displayName: string;
}

function actorOf(
  role: UserRole,
  userId: string,
  partnerId: string | null,
  displayName: string,
): AuthActor {
  return {
    userId,
    email: "",
    name: displayName,
    role,
    partnerId,
  };
}

/**
 * Petakan nomor WhatsApp ke aktor Avisa. Urutan:
 * 1) wa_accounts yang sudah terverifikasi (cepat, sumber kebenaran setelah OTP),
 * 2) direktori resmi: partners.phone (mitra) atau WA_PELELANG_PHONE (pelelang),
 *    lalu verifikasi lewat port (default: otomatis "directory"; OTP nanti).
 * Nomor tak dikenal / belum terverifikasi -> null (tidak menyentuh domain).
 */
export async function resolveWaActor(
  phoneRaw: string,
  deps: { verify?: boolean; verifier?: PhoneVerificationPort } = {},
): Promise<ResolvedWaActor | null> {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return null;
  const db = getDb();

  const account = await findWaAccount(db, phone);
  if (account?.status === "verified") {
    const role = account.role === "pelelang" ? "pelelang" : "mitra";
    const partnerId = role === "mitra" ? account.partnerId : null;
    if (role === "mitra" && !partnerId) return null;
    const partner = partnerId ? await findPartner(db, partnerId) : null;
    const displayName =
      partner?.name ?? (role === "pelelang" ? "Pelelang TPI" : (partnerId ?? "Mitra"));
    return {
      actor: actorOf(role, account.userId, partnerId, displayName),
      partnerScopeId: partnerId ?? PELELANG_ID,
      source: "wa_accounts",
      verificationMethod: account.verificationMethod,
      displayName,
    };
  }

  // Belum ada di wa_accounts: cocokkan dengan direktori resmi.
  let candidate: PhoneCandidate | null = null;
  const partnerId = await findPartnerIdByPhone(db, phone);
  if (partnerId) {
    const partner = await findPartner(db, partnerId);
    const userId = (await findUserIdByPartnerId(db, partnerId)) ?? `wa-mitra:${partnerId}`;
    candidate = {
      phone,
      role: "mitra",
      userId,
      partnerId,
      displayName: partner?.name ?? partnerId,
    };
  } else if (pelelangPhone() && normalizePhone(pelelangPhone() as string) === phone) {
    const userId = (await findPelelangUserId(db)) ?? "wa-pelelang";
    candidate = {
      phone,
      role: "pelelang",
      userId,
      partnerId: null,
      displayName: "Pelelang TPI",
    };
  }
  if (!candidate) return null;

  const verifier = deps.verify === false ? null : (deps.verifier ?? directoryPhoneVerifier);
  const verification = verifier
    ? await verifier.verify(candidate)
    : { verified: false, method: "directory" as const };
  if (!verification.verified) {
    await upsertWaAccount(db, {
      phone,
      role: candidate.role,
      userId: candidate.userId,
      partnerId: candidate.partnerId,
      method: verification.method,
      status: "pending",
    });
    return null;
  }
  await upsertWaAccount(db, {
    phone,
    role: candidate.role,
    userId: candidate.userId,
    partnerId: candidate.partnerId,
    method: verification.method,
  });
  return {
    actor: actorOf(candidate.role, candidate.userId, candidate.partnerId, candidate.displayName),
    partnerScopeId: candidate.partnerId ?? PELELANG_ID,
    source: "directory",
    verificationMethod: verification.method,
    displayName: candidate.displayName,
  };
}

/**
 * Cek baca-saja apakah nomor dikenal Avisa (tanpa menulis wa_accounts).
 * Dipakai socket Baileys untuk memutuskan apakah voice note boleh diunduh.
 */
export async function isKnownWaNumber(phoneRaw: string): Promise<boolean> {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return false;
  const db = getDb();
  const account = await findWaAccount(db, phone);
  if (account?.status === "verified") return true;
  if (await findPartnerIdByPhone(db, phone)) return true;
  const pelelang = pelelangPhone();
  return Boolean(pelelang && normalizePhone(pelelang) === phone);
}
