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
