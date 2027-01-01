import {
  Boxes,
  ClipboardList,
  GitBranch,
  Handshake,
  LayoutDashboard,
  Mic,
  PackageCheck,
  ReceiptText,
  Send,
  Settings,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "../../types/api";

export type NavBadgeKey = "mitraPendingOffers" | "tpiEscalatedOffers";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badgeKey?: NavBadgeKey;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const PELELANG_NAV_GROUPS: NavGroup[] = [
  {
    label: "Operasional",
    items: [
      { to: "/tpi/dashboard", label: "Papan Operasi", icon: LayoutDashboard, end: true },
      { to: "/tpi/intake", label: "Catat Tangkapan", icon: Mic },
      { to: "/tpi/stock", label: "Kelola Stok", icon: Boxes },
      { to: "/tpi/allocations", label: "Rencana Alokasi", icon: GitBranch },
    ],
  },
  {
    label: "Komersial",
    items: [
      {
        to: "/tpi/offers",
        label: "Daftar Penawaran",
        icon: Send,
        badgeKey: "tpiEscalatedOffers",
      },
      { to: "/tpi/deals", label: "Transaksi & Piutang", icon: Handshake },
      { to: "/tpi/reports", label: "Laporan & Trace", icon: ClipboardList },
    ],
  },
  {
    label: "Sistem",
    items: [
      { to: "/tpi/mitra", label: "Mitra & Undangan", icon: Users },
      { to: "/tpi/settings", label: "Pengaturan", icon: Settings },
    ],
  },
];

export const MITRA_NAV_GROUPS: NavGroup[] = [
  {
    label: "Menu Utama",
    items: [
      { to: "/mitra/dashboard", label: "Ringkasan", icon: LayoutDashboard, end: true },
      {
        to: "/mitra/offers",
        label: "Penawaran Masuk",
        icon: PackageCheck,
        badgeKey: "mitraPendingOffers",
      },
      { to: "/mitra/demands", label: "Kebutuhan Harian", icon: SlidersHorizontal },
    ],
  },
  {
    label: "Riwayat & Akun",
    items: [
      { to: "/mitra/deals", label: "Transaksi & Tagihan", icon: ReceiptText },
      { to: "/mitra/settings", label: "Pengaturan", icon: Settings },
    ],
  },
];

export function getNavGroups(role: UserRole): NavGroup[] {
  return role === "mitra" ? MITRA_NAV_GROUPS : PELELANG_NAV_GROUPS;
}

export function getActiveNavMeta(
  role: UserRole,
  pathname: string,
): { group: string; label: string } {
  const groups = getNavGroups(role);
  for (const group of groups) {
    for (const item of group.items) {
      if (item.end ? pathname === item.to : pathname.startsWith(item.to)) {
        return { group: group.label, label: item.label };
      }
    }
  }
  return {
    group: role === "mitra" ? "Portal Mitra" : "Portal TPI",
    label: role === "mitra" ? "Ringkasan" : "Papan Operasi",
  };
}
