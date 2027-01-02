import { api } from "./api";
import type { AuthUser } from "../types/api";

interface SessionPayload {
  user?: AuthUser;
}

export async function fetchSession(): Promise<AuthUser | null> {
  const { data } = await api.get<SessionPayload | null>("/api/auth/get-session");
  return data?.user ?? null;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  const { data } = await api.post<{ user: AuthUser }>("/api/auth/sign-in/email", {
    email,
    password,
  });
  return data.user;
}

export async function signOutSession(): Promise<void> {
  await api.post("/api/auth/sign-out", {});
}

/**
 * Mulai login Google lewat Better Auth (`POST /api/auth/sign-in/social`).
 * Respons native berisi `{ url }`; browser diarahkan ke halaman consent Google
 * lalu kembali ke `callbackPath` setelah login.
 */
export async function startGoogleSignIn(callbackPath: string): Promise<void> {
  const res = await api.post<{ url?: string; redirect?: boolean }>("/api/auth/sign-in/social", {
    provider: "google",
    // Absolut dari origin frontend: pada deployment split-domain (frontend dan
    // API beda host) path relatif diselesaikan Better Auth terhadap baseURL API,
    // sehingga pengguna mendarat di /continue milik API yang tidak ada rutenya.
    callbackURL: new URL(callbackPath, window.location.origin).toString(),
  });
  const url = res.data?.url;
  if (!url) {
    throw new Error("Login Google tidak mengembalikan URL pengalihan.");
  }
  window.location.assign(url);
}
