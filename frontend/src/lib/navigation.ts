import type { AuthUser } from "../types/api";

/** Halaman tujuan setelah login sukses sesuai peran dan status tautan mitra. */
export function landingPathFor(user: AuthUser): string {
  if (user.role === "pelelang") return "/tpi/dashboard";
  return user.partnerId ? "/mitra/dashboard" : "/onboarding";
}

/** Hanya izinkan path internal (cegah open redirect lewat ?redirect=//evil.com). */
export function safeRedirect(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

/** Ambil token undangan dari tempelan link penuh (`.../invite/<token>`) atau token polos. */
export function extractInviteToken(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const match = value.match(/\/invite\/([A-Za-z0-9_-]+)/);
  if (match?.[1]) return match[1];
  if (/^[A-Za-z0-9_-]{16,}$/.test(value)) return value;
  return null;
}
