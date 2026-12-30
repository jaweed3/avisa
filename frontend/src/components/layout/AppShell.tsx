import {
  ClipboardList,
  Fish,
  GitBranch,
  Handshake,
  LayoutDashboard,
  LogOut,
  Mic,
  Send,
  Smartphone,
} from "lucide-react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useAuthStore } from "../../stores/auth.store";

const PELELANG_NAV = [
  { to: "/", label: "Papan Operasi", icon: LayoutDashboard, end: true },
  { to: "/intake", label: "Catat Tangkapan", icon: Mic, end: false },
  { to: "/allocations", label: "Rencana Alokasi", icon: GitBranch, end: false },
  { to: "/offers", label: "Daftar Penawaran", icon: Send, end: false },
  { to: "/deals", label: "Transaksi & Piutang", icon: Handshake, end: false },
  { to: "/reports", label: "Laporan & Trace", icon: ClipboardList, end: false },
] as const;

export function AppShell() {
  const { user, signOut } = useAuthStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    void navigate("/login", { replace: true });
  };

  if (user?.role === "mitra") {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ocean-600 text-white">
                <Smartphone className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-none text-slate-900">Avisa Mitra</p>
                <p className="mt-0.5 text-xs text-slate-500">{user.name}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-lg px-4 py-5">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-600 text-white">
            <Fish className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-slate-900">Avisa</p>
            <p className="text-xs text-slate-500">Alokasi TPI & Koperasi</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {PELELANG_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-ocean-50 text-ocean-800"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-4">
          <p className="text-xs font-medium text-slate-900">{user?.name}</p>
          <p className="truncate text-xs text-slate-500">{user?.email}</p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Fish className="h-5 w-5 text-ocean-600" />
              <span className="font-semibold text-slate-900">Avisa</span>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
          <nav className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {PELELANG_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `shrink-0 rounded-full px-3 py-1 text-xs font-medium ${
                    isActive ? "bg-ocean-600 text-white" : "bg-slate-100 text-slate-700"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
