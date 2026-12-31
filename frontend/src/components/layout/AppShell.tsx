import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { USE_MOCK } from "../../lib/api";
import { useAuthStore } from "../../stores/auth.store";
import { useBoardStore } from "../../stores/board.store";
import { getActiveNavMeta, getNavGroups } from "./nav";
import { Sidebar } from "./Sidebar";

export function AppShell() {
  const { user, signOut } = useAuthStore();
  const { offers } = useBoardStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (!user) return null;

  const isMitra = user.role === "mitra";
  const navGroups = getNavGroups(user.role);
  const activeMeta = getActiveNavMeta(user.role, pathname);

  const badges = isMitra
    ? { mitraPendingOffers: offers.filter((o) => o.status === "sent").length }
    : { tpiEscalatedOffers: offers.filter((o) => o.status === "negotiating").length };

  const handleLogout = async () => {
    await signOut();
    void navigate("/", { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-ocean-800/40 lg:block">
        <Sidebar
          user={user}
          groups={navGroups}
          badges={badges}
          onLogout={() => void handleLogout()}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Tutup latar menu"
            className="fixed inset-0 bg-ocean-900/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            <Sidebar
              user={user}
              groups={navGroups}
              badges={badges}
              showClose
              onClose={() => setDrawerOpen(false)}
              onNavigate={() => setDrawerOpen(false)}
              onLogout={() => void handleLogout()}
            />
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Buka menu navigasi"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-ocean-800 transition hover:bg-ocean-50 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-lagoon-teal">
                  {activeMeta.group}
                </p>
                <p className="truncate font-display text-sm font-bold leading-tight text-ocean-900">
                  {activeMeta.label}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {USE_MOCK && (
                <span
                  title="Frontend sedang memakai data JSON mock (VITE_USE_MOCK=true)"
                  className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800"
                >
                  Mock JSON
                </span>
              )}
              <span
                className={`hidden items-center rounded-full border px-2.5 py-1 text-[11px] font-bold sm:inline-flex ${
                  isMitra
                    ? "border-teal-bright/35 bg-ocean-50 text-ocean-800"
                    : "border-ocean-200 bg-ocean-50 text-ocean-700"
                }`}
              >
                {isMitra ? "Portal Mitra" : "Pelelang TPI"}
              </span>
              <span className="max-w-[140px] truncate text-xs font-semibold text-slate-700 sm:max-w-[200px]">
                {user.name}
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
