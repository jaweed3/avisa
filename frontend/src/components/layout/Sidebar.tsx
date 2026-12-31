import { LogOut, X } from "lucide-react";
import { Link, NavLink } from "react-router";
import type { AuthUser } from "../../types/api";
import { BrandLogo } from "../ui/BrandLogo";
import type { NavBadgeKey, NavGroup } from "./nav";

interface SidebarProps {
  user: AuthUser;
  groups: NavGroup[];
  badges: Partial<Record<NavBadgeKey, number>>;
  onNavigate?: () => void;
  onLogout: () => void;
  showClose?: boolean;
  onClose?: () => void;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AV";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function Sidebar({
  user,
  groups,
  badges,
  onNavigate,
  onLogout,
  showClose = false,
  onClose,
}: SidebarProps) {
  const isMitra = user.role === "mitra";
  const subtitle = isMitra ? "Portal Mitra Pembeli" : "Alokasi TPI & Koperasi";
  const roleLabel = isMitra ? "Mitra" : "Pelelang TPI";

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-ocean-800 via-ocean-900 to-[#03142a] text-ocean-100">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
        <Link
          to="/"
          onClick={onNavigate}
          className="group flex min-w-0 items-center"
          title="Kembali ke beranda Avisa"
        >
          <BrandLogo variant="white" size="md" subtitle={subtitle} />
        </Link>
        {showClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu navigasi"
            className="rounded-lg p-1.5 text-ocean-200 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="px-4 pt-4">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
            isMitra
              ? "border-teal-bright/35 bg-lagoon-teal/20 text-teal-bright"
              : "border-ocean-300/30 bg-ocean-bright/25 text-ocean-50"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isMitra ? "bg-teal-bright" : "bg-ocean-200"}`}
          />
          {roleLabel}
        </span>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-ocean-200/55">
              {group.label}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const badgeCount = item.badgeKey ? (badges[item.badgeKey] ?? 0) : 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `group relative flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        isActive
                          ? "bg-ocean-bright/30 text-white shadow-sm ring-1 ring-teal-bright/35"
                          : "text-ocean-100/80 hover:bg-white/[0.06] hover:text-white"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full transition ${
                              isActive ? "bg-teal-bright" : "bg-transparent"
                            }`}
                          />
                          <Icon
                            className={`h-4 w-4 shrink-0 transition ${
                              isActive
                                ? "text-teal-bright"
                                : "text-ocean-200/70 group-hover:text-white"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badgeCount > 0 && (
                          <span
                            className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                              item.badgeKey === "tpiEscalatedOffers"
                                ? "bg-urgency-coral text-white"
                                : "bg-teal-bright/25 text-teal-bright ring-1 ring-teal-bright/40"
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3.5">
        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ocean-bright to-lagoon-teal text-xs font-extrabold text-white shadow-sm">
              {initialsOf(user.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">{user.name}</p>
              <p className="truncate text-[11px] text-ocean-200/75">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-ocean-50 transition hover:border-white/30 hover:bg-white/15"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}
