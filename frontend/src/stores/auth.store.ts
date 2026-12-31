import { create } from "zustand";
import { extractApiError } from "../lib/api";
import { fetchSession, signInWithEmail, signOutSession } from "../lib/auth";
import type { AuthUser } from "../types/api";
import { useBoardStore } from "./board.store";

interface AuthState {
  user: AuthUser | null;
  status: "idle" | "loading" | "authenticated" | "unauthenticated";
  error: string | null;
  bootstrap: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: "idle",
  error: null,

  bootstrap: async () => {
    set({ status: "loading", error: null });
    try {
      const user = await fetchSession();
      set({ user, status: user ? "authenticated" : "unauthenticated" });
    } catch {
      set({ user: null, status: "unauthenticated" });
    }
  },

  signIn: async (email, password) => {
    set({ error: null });
    try {
      const user = await signInWithEmail(email, password);
      set({ user, status: "authenticated" });
      return user;
    } catch (error) {
      const message = extractApiError(error);
      set({ error: message });
      throw new Error(message);
    }
  },

  signOut: async () => {
    try {
      await signOutSession();
    } finally {
      useBoardStore.getState().reset();
      set({ user: null, status: "unauthenticated", error: null });
    }
  },

  clearError: () => set({ error: null }),
}));
