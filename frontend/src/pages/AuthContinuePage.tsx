import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router";
import { landingPathFor } from "../lib/navigation";
import { useAuthStore } from "../stores/auth.store";

/**
 * Tujuan balik setelah login Google (`/continue`): arahkan pengguna ke halaman
 * sesuai perannya — pelelang ke papan TPI, mitra tertaut ke dashboard mitra,
 * mitra belum tertaut ke /onboarding.
 */
export function AuthContinuePage() {
  const navigate = useNavigate();
  const { user, status, bootstrap } = useAuthStore();

  useEffect(() => {
    if (status === "idle") void bootstrap();
  }, [status, bootstrap]);

  useEffect(() => {
    if (status !== "authenticated" || !user) return;
    void navigate(landingPathFor(user), { replace: true });
  }, [status, user, navigate]);

  if (status === "unauthenticated") {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
      Menyiapkan halaman kamu...
    </div>
  );
}
