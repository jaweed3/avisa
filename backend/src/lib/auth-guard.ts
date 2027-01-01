import { ForbiddenError, UnauthorizedError } from "../shared/errors";
import type { RespondInput } from "../shared/schemas";
import { ACTOR_TOKEN_HEADER, verifyActorToken } from "./actor-token";
import { getAuth } from "./auth";

export type UserRole = "pelelang" | "mitra";

export interface AuthActor {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  partnerId: string | null;
}

export function normalizeRole(raw: unknown): UserRole {
  return raw === "pelelang" ? "pelelang" : "mitra";
}

/**
 * Aktor dari token internal (aksi agent yang lahir di luar sesi browser, mis. WhatsApp).
 * Token hanya membawa identitas; otorisasi peran tetap di requireRole di bawah.
 */
function actorFromToken(headers: Headers): AuthActor | null {
  const token = headers.get(ACTOR_TOKEN_HEADER);
  if (!token) return null;
  const payload = verifyActorToken(token);
  if (!payload) {
    throw new UnauthorizedError(
      "Token aktor tidak valid atau sudah kedaluwarsa.",
      "INVALID_ACTOR_TOKEN",
    );
  }
  return {
    userId: payload.userId,
    email: "",
    name: payload.channel === "wa" ? `WhatsApp ${payload.role}` : payload.role,
    role: payload.role,
    partnerId: payload.partnerId,
  };
}

/**
 * Akun yang sudah login (session Better Auth / token aktor), tanpa syarat mitra
 * sudah tertaut ke data mitra. Dipakai alur undangan (`POST /api/invites/:token/accept`).
 */
export async function requireAuthAccount(headers: Headers): Promise<AuthActor> {
  const fromToken = actorFromToken(headers);
  if (fromToken) return fromToken;
  const session = await getAuth().api.getSession({ headers });
  if (!session) throw new UnauthorizedError();
  const user = session.user as {
    id: string;
    email: string;
    name: string;
    role?: string | null;
    partnerId?: string | null;
  };
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: normalizeRole(user.role),
    partnerId: user.partnerId ?? null,
  };
}

export async function requireSession(headers: Headers): Promise<AuthActor> {
  const actor = await requireAuthAccount(headers);
  if (actor.role === "mitra" && !actor.partnerId) {
    throw new ForbiddenError("Akun mitra belum terhubung ke data mitra.", "PARTNER_NOT_LINKED");
  }
  return actor;
}

export async function requireRole(
  headers: Headers,
  allowed: readonly UserRole[],
): Promise<AuthActor> {
  const actor = await requireSession(headers);
  if (!allowed.includes(actor.role)) {
    throw new ForbiddenError(
      `Akses ditolak: endpoint ini khusus ${allowed.join("/")}.`,
      "FORBIDDEN_ROLE",
    );
  }
  return actor;
}

/**
 * Pengaman klaim verbal/body: mitra tidak pernah bisa menyetel approvedByPelelang
 * lewat payload HTTP. Flag tersebut hanya sah bila pengirimnya pelelang terautentikasi.
 */
export function sanitizeOfferRespondInput(actor: AuthActor, input: RespondInput): RespondInput {
  if (actor.role === "mitra") {
    return { ...input, approvedByPelelang: false };
  }
  return input;
}
