import { Users } from "lucide-react";
import type { Partner } from "../../types/api";

interface PartnerDirectoryListProps {
  partners: Partner[];
  loading: boolean;
}

/** Daftar mitra yang sudah terdaftar sebagai penerima alokasi. */
export function PartnerDirectoryList({ partners, loading }: PartnerDirectoryListProps) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
          <Users className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="font-display text-base font-bold text-ocean-900">Daftar Mitra</h2>
          <p className="text-xs text-slate-500">
            Mitra yang sudah terdaftar sebagai penerima alokasi.
          </p>
        </div>
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Memuat mitra...</p>
      ) : partners.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Belum ada mitra terdaftar.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {partners.map((partner) => (
            <li key={partner.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800">{partner.name}</p>
                <p className="text-xs text-slate-500">
                  {partner.kind} · grade {partner.grades.join("/")} · {partner.capacity_kg} kg/hari
                  · Rp{partner.base_price}/kg
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
