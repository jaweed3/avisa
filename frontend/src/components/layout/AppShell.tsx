import {
  ClipboardList,
  GitBranch,
  Handshake,
  LayoutDashboard,
  LogOut,
  Mic,
  Send,
} from "lucide-react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useAuthStore } from "../../stores/auth.store";

const PELELANG_NAV = [
  { to: "/dashboard", label: "Papan Operasi", icon: LayoutDashboard, end: true },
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
    void navigate("/", { replace: true });
  };

  if (user?.role === "mitra") {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="sticky top-0 z-10 border-b border-ocean-100 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
            <Link to="/" className="flex items-center gap-2.5">
              <img
                src="/assets/brand/favicon.svg"
                alt="Logo Avisa"
                className="h-8 w-8 rounded-lg shadow-sm"
              />
              <div>
                <p className="text-sm font-bold leading-none text-ocean-800">Avisa Mitra</p>
                <p className="mt-0.5 text-xs text-slate-500">{user.name}</p>
              </div>
            </Link>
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
      <aside className="hidden w-64 shrink-0 flex-col border-r border-ocean-100 bg-white md:flex">
        <Link
          to="/"
          className="flex items-center gap-2.5 border-b border-ocean-100 px-5 py-4 transition hover:bg-ocean-50/50"
          title="Kembali ke beranda Avisa"
        >
          <img
            src="/assets/brand/favicon.svg"
            alt="Logo Avisa"
            className="h-9 w-9 rounded-xl shadow-sm"
          />
          <div>
            <p className="text-base font-black leading-none tracking-tight text-ocean-600">AVISA</p>
            <p className="mt-0.5 text-[11px] font-semibold text-lagoon-teal">
              Alokasi TPI &amp; Koperasi
            </p>
          </div>
        </Link>
        <nav className="flex-1 space-y-1 p-3">
          {PELELANG_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? "bg-ocean-50 font-semibold text-ocean-600 ring-1 ring-ocean-200/70"
                      : "text-slate-600 hover:bg-slate-100 hover:text-ocean-800"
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
        <header className="border-b border-ocean-100 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <img
                src="/assets/brand/favicon.svg"
                alt="Logo Avisa"
                className="h-7 w-7 rounded-lg"
              />
              <span className="font-black tracking-tight text-ocean-600">AVISA</span>
            </Link>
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
