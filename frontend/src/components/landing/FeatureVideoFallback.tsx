import {
  Bot,
  Check,
  Clock,
  Lock,
  Mic,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { ProductFeatureItem } from "./landingData";

interface FeatureVideoFallbackProps {
  feature: ProductFeatureItem;
}

export function FeatureVideoFallback({ feature }: FeatureVideoFallbackProps) {
  if (feature.id === "intake") {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-br from-[#072b52] via-[#062344] to-[#041830] p-5 sm:p-7">
        <div className="flex items-center gap-2.5 self-end rounded-2xl rounded-br-sm border border-teal-bright/30 bg-ocean-700/80 px-3.5 py-2.5 text-xs text-white">
          <Mic className="h-4 w-4 shrink-0 text-teal-bright" />
          <span>
            &ldquo;Tongkol 120 kg grade A es cukup, Cakalang 45 kg grade B es tipis&rdquo;
          </span>
        </div>
        <div className="rounded-2xl border border-ocean-200/25 bg-ocean-900/80 p-4">
          <div className="flex items-center gap-2 text-[11px] font-extrabold text-teal-bright">
            <Bot className="h-4 w-4" />
            <span>Konfirmasi Baca Ulang · 2 Batch Terdeteksi</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-ocean-200/15 bg-ocean-800/70 p-2.5">
              <p className="text-xs font-extrabold text-white">Tongkol · Grade A</p>
              <p className="mt-0.5 text-[11px] text-ocean-100/85 tabular-nums">
                120 kg · Es Cukup · Prioritas Resto
              </p>
            </div>
            <div className="rounded-xl border border-ocean-200/15 bg-ocean-800/70 p-2.5">
              <p className="text-xs font-extrabold text-white">Cakalang · Grade B</p>
              <p className="mt-0.5 text-[11px] text-ocean-100/85 tabular-nums">
                45 kg · Es Tipis · Prioritas UMKM
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (feature.id === "alokasi") {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-br from-[#072b52] via-[#062344] to-[#041830] p-5 sm:p-7">
        <div className="flex items-center justify-between text-xs font-extrabold text-sky-300">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-4 w-4" />
            <span>Rencana Alokasi Berbasis Kesegaran</span>
          </span>
          <span className="rounded-full border border-sky-300/35 bg-sky-400/15 px-2.5 py-0.5 text-[10px] text-sky-200">
            Aturan Server
          </span>
        </div>
        <div className="space-y-2">
          {[
            {
              name: "Resto Bahari",
              fish: "Tongkol A · 60 kg",
              price: "Rp32.000/kg",
              diff: "+Rp4.000 vs tengkulak",
            },
            {
              name: "Pasar Segar",
              fish: "Tongkol A · 60 kg",
              price: "Rp30.500/kg",
              diff: "+Rp2.500 vs tengkulak",
            },
            {
              name: "Pengolah Pindang",
              fish: "Cakalang B · 45 kg",
              price: "Rp24.000/kg",
              diff: "Serap cepat es tipis",
            },
          ].map((row) => (
            <div
              key={row.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ocean-200/15 bg-ocean-900/75 px-3.5 py-2.5"
            >
              <div>
                <p className="text-xs font-extrabold text-white">{row.name}</p>
                <p className="text-[11px] text-ocean-100/80 tabular-nums">{row.fish}</p>
              </div>
              <div className="text-right">
                <p className="font-display text-xs font-extrabold text-teal-bright tabular-nums">
                  {row.price}
                </p>
                <p className="text-[10px] text-emerald-300 tabular-nums">{row.diff}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (feature.id === "nego") {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-br from-[#072b52] via-[#062344] to-[#041830] p-5 sm:p-7">
        <div className="flex items-center justify-between rounded-xl border border-amber-300/35 bg-amber-400/10 px-4 py-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-200">
            <ShieldCheck className="h-4 w-4 text-amber-300" />
            <span>Approval Gate Terbuka · 3 Penawaran Aktif</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-200 tabular-nums">
            <Clock className="h-3.5 w-3.5" />
            <span>14 mnt</span>
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-400/30 bg-ocean-900/80 p-3.5">
            <p className="text-[11px] font-extrabold text-emerald-300">Dalam Batas Izin</p>
            <p className="mt-1 text-xs font-bold text-white">Nego Rp31.000/kg disetujui otomatis</p>
            <p className="mt-1 text-[11px] text-ocean-100/80">Sesuai plafon kebijakan pelelang.</p>
          </div>
          <div className="rounded-xl border border-amber-300/35 bg-ocean-900/80 p-3.5">
            <p className="text-[11px] font-extrabold text-amber-300">Eskalasi ke Pelelang</p>
            <p className="mt-1 text-xs font-bold text-white">Tawar di bawah batas dasar ditahan</p>
            <p className="mt-1 text-[11px] text-ocean-100/80">
              Menunggu keputusan manual pelelang.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (feature.id === "deal") {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-br from-[#072b52] via-[#062344] to-[#041830] p-5 sm:p-7">
        <div className="rounded-2xl border border-emerald-400/35 bg-ocean-900/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
              <Lock className="h-4 w-4" />
              <span>Deal Terkunci Atomik · 0 Bentrok Stok</span>
            </span>
            <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
              Tercatat DB
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-ocean-800/75 p-2.5">
              <p className="text-[10px] text-ocean-200/80">Timbang Aktual</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-white tabular-nums">
                58,5 kg
              </p>
            </div>
            <div className="rounded-xl bg-ocean-800/75 p-2.5">
              <p className="text-[10px] text-ocean-200/80">Subtotal Deal</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-teal-bright tabular-nums">
                Rp1,87 jt
              </p>
            </div>
            <div className="rounded-xl bg-ocean-800/75 p-2.5">
              <p className="text-[10px] text-ocean-200/80">Status Piutang</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-emerald-300">Lunas</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col justify-center gap-3 bg-gradient-to-br from-[#072b52] via-[#062344] to-[#041830] p-5 sm:p-7">
      <div className="flex items-center justify-between text-xs font-extrabold text-rose-300">
        <span className="inline-flex items-center gap-1.5">
          <RefreshCw className="h-4 w-4" />
          <span>Redistribusi Otomatis &amp; Laporan Tutup Hari</span>
        </span>
        <span className="inline-flex items-center gap-1 text-emerald-300">
          <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          <span>96% Terserap</span>
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-rose-300/30 bg-ocean-900/80 p-3.5">
          <p className="text-[11px] font-bold text-rose-200">Pengalihan Jatah Cepat</p>
          <p className="mt-1 text-xs text-ocean-100/85">
            Mitra diam melewati tenggat; 45 kg langsung dialihkan ke Pengolah Pindang sebelum mutu
            jatuh.
          </p>
        </div>
        <div className="rounded-xl border border-teal-bright/30 bg-ocean-900/80 p-3.5">
          <p className="text-[11px] font-bold text-teal-200">Ringkasan Tutup Hari</p>
          <p className="mt-1 font-display text-lg font-extrabold text-white tabular-nums">
            165 kg terselamatkan
          </p>
          <p className="text-[11px] text-ocean-100/80">Ekspor ringkasan Excel &amp; jejak agent</p>
        </div>
      </div>
    </div>
  );
}
