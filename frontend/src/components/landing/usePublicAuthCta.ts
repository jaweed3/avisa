import { useEffect } from "react";
import { useAuthStore } from "../../stores/auth.store";

export interface PublicAuthCta {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function usePublicAuthCta(): PublicAuthCta {
  const { user, status, bootstrap } = useAuthStore();

  useEffect(() => {
    if (status === "idle") {
      void bootstrap();
    }
  }, [status, bootstrap]);

  const isAuthenticated = Boolean(user);
  const primaryCtaTo = user
    ? user.role === "mitra"
      ? "/mitra/dashboard"
      : "/tpi/dashboard"
    : "/login";
  const primaryCtaLabel = user
    ? user.role === "mitra"
      ? "Portal Mitra"
      : "Papan Operasi"
    : "Masuk";

  return { isAuthenticated, primaryCtaTo, primaryCtaLabel };
}
