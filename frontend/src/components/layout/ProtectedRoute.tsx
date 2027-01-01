import { useEffect } from "react";
import { Navigate, Outlet } from "react-router";
import { useAuthStore } from "../../stores/auth.store";
import type { UserRole } from "../../types/api";

interface ProtectedRouteProps {
  allowedRoles: readonly UserRole[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, status, bootstrap } = useAuthStore();

  useEffect(() => {
    if (status === "idle") {
      void bootstrap();
    }
  }, [status, bootstrap]);

  if (status === "idle" || status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Memuat sesi Avisa...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Mitra yang belum tertaut ke data mitra (mis. baru login Google tanpa undangan)
  // diarahkan ke halaman onboarding untuk menempelkan link undangan dari LPI.
  if (user.role === "mitra" && !user.partnerId) {
    return <Navigate to="/onboarding" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === "mitra" ? "/mitra/dashboard" : "/tpi/dashboard"} replace />;
  }

  return <Outlet />;
}
