import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { formatKg, formatRupiah } from "../../lib/format";
import { INITIAL_SIM_OFFERS, type SimOffer } from "./landingData";

type SimStage = "gate" | "offered" | "adapted" | "locked";

function cloneOffers(): SimOffer[] {
  return INITIAL_SIM_OFFERS.map((offer) => ({ ...offer }));
}

const STATUS_STYLE: Record<SimOffer["status"], { label: string; className: string }> = {
  gate: {
    label: "Menunggu Approval Gate",
    className: "border-amber-300/45 bg-amber-400/15 text-amber-100",
  },
  offered: {
    label: "Penawaran Aktif",
    className: "border-ocean-200/45 bg-ocean-bright/25 text-ocean-50",
  },
  escalated: {
    label: "Dieskalasikan ke Pelelang",
    className: "border-urgency-coral/60 bg-urgency-coral/20 text-rose-100",
  },
  expired: {
    label: "Kedaluwarsa (Dialihkan)",
    className: "border-slate-400/40 bg-slate-500/20 text-slate-200",
  },
  adapted: {
    label: "Terima Alihan +50 kg",
    className: "border-teal-bright/55 bg-lagoon-teal/30 text-teal-100",
  },
  locked: {
    label: "Deal Terkunci",
    className: "border-lock-green/60 bg-lock-green/20 text-emerald-100",
  },
};

interface ApprovalGateSimulatorProps {
  primaryCtaTo: string;
}

export function ApprovalGateSimulator({ primaryCtaTo }: ApprovalGateSimulatorProps) {
  const [stage, setStage] = useState<SimStage>("gate");
  const [offers, setOffers] = useState<SimOffer[]>(() => cloneOffers());
  const [guardBanner, setGuardBanner] = useState<string | null>(null);
  const [logText, setLogText] = useState(
    "Agent sudah menyusun draft alokasi dari input pelelang. Penawaran belum dapat terkirim sebelum disetujui di Approval Gate.",
  );

  const activeOffers = offers.filter((offer) => offer.status !== "expired");
  const totalActiveKg = activeOffers.reduce((sum, offer) => sum + offer.kg, 0);
  const lockedKg = offers
    .filter((offer) => offer.status === "locked")
    .reduce((sum, offer) => sum + offer.kg, 0);
  const remainingKg = totalActiveKg - lockedKg;

  const dealValue = activeOffers.reduce((sum, offer) => sum + offer.kg * offer.pricePerKg, 0);
  const tengkulakValue = activeOffers.reduce(
    (sum, offer) => sum + offer.kg * offer.tengkulakPricePerKg,
    0,
  );
  const deltaVsTengkulak = dealValue - tengkulakValue;

  const handleApprove = () => {
    setGuardBanner(null);
    setOffers((prev) => prev.map((offer) => ({ ...offer, status: "offered", note: undefined })));
    setStage("offered");
    setLogText(
      "Approval Gate terbuka. Penawaran terkirim serentak ke 4 mitra. Anda bisa uji klaim manipulasi, skenario mitra diam, atau langsung kunci deal.",
    );
  };

  const handleTestSpoof = () => {
    setOffers((prev) =>
      prev.map((offer) =>
        offer.id === "sim-bahari"
          ? {
              ...offer,
              status: "escalated",
              note: 'Klaim chat: "Pelelang sudah setuju Rp 20.000/kg" → ditolak server, tetap pakai Rp 32.000/kg sampai pelelang putuskan.',
            }
          : offer,
      ),
    );
    setGuardBanner(
      "409 ESCALATED_NEGOTIATION_LOCKED — Field approved_by_pelelang dari mitra dipaksa false oleh server. Agent menolak mengunci harga Rp 20.000/kg tanpa izin resmi pelelang.",
    );
    setLogText(
      "Manipulasi berhasil ditahan! Resto Bahari masuk status eskalasi agar pelelang mengambil keputusan manual.",
    );
  };

  const handleSimulateExpire = () => {
    setGuardBanner(null);
    setOffers((prev) =>
      prev.map((offer) => {
        if (offer.id === "sim-layar") {
          return {
            ...offer,
            status: "expired",
            note: "Tidak merespons sampai tenggat waktu habis.",
          };
        }
        if (offer.id === "sim-segar") {
          return {
            ...offer,
            kg: 60,
            status: "adapted",
            note: "Kuota bertambah 10 kg + 50 kg alihan Resto Layar (masih di bawah kapasitas 80 kg).",
          };
        }
        if (offer.status === "escalated") {
          return {
            ...offer,
            status: "offered",
            note: "Disetujui ulang pelelang di harga resmi Rp 32.000/kg.",
          };
        }
        return offer;
      }),
    );
    setStage("adapted");
    setLogText(
      "Adaptasi selesai: jatah 50 kg Resto Layar yang diam dialihkan ke Pasar Segar agar Tongkol Grade A tetap terserap sebelum turun mutu.",
    );
  };

  const handleLockAll = () => {
    setGuardBanner(null);
    setOffers((prev) =>
      prev.map((offer) =>
        offer.status === "expired"
          ? offer
          : {
              ...offer,
              status: "locked",
              note:
                offer.id === "sim-bahari" && offer.status === "escalated"
                  ? "Pelelang mempertahankan harga resmi Rp 32.000/kg; deal terkunci."
                  : offer.note,
            },
      ),
    );
    setStage("locked");
    setLogText(
      "Seluruh 165 kg batch terkunci via transaksi database tanpa stok ganda. Laporan akhir hari siap dicatat beserta selisih nilai terhadap harga tengkulak.",
    );
  };

  const handleReset = () => {
    setOffers(cloneOffers());
    setStage("gate");
    setGuardBanner(null);
    setLogText(
      "Agent sudah menyusun draft alokasi dari input pelelang. Penawaran belum dapat terkirim sebelum disetujui di Approval Gate.",
    );
  };

  const stageLabel =
    stage === "gate"
      ? "Tahap 1 · Menunggu Approval Gate"
      : stage === "offered"
        ? "Tahap 2 · Communicate & Nego"
        : stage === "adapted"
          ? "Tahap 3 · Adapt Berhasil"
          : "Selesai · Deal Terkunci";

  return (
    <div className="overflow-hidden rounded-3xl border border-ocean-200/30 bg-ocean-900/95 shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-ocean-600 via-ocean-bright to-lagoon-teal px-5 py-4">
        <div className="flex items-center gap-2.5 text-white">
          <ShieldCheck className="h-5 w-5 shrink-0" />
          <div>
            <h3 className="text-sm font-extrabold sm:text-base">
              Simulasi Papan Kendali · Skenario Tunggal TPI
            </h3>
            <p className="text-[11px] font-medium text-ocean-50/90">
              Simulasi Interaktif · Memakai data mitra &amp; harga dari seed.ts (bukan live API)
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-ocean-900/45 px-3 py-1 text-[11px] font-bold text-white">
          <Clock className="h-3.5 w-3.5 text-teal-bright" />
          {stageLabel}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ocean-200/15 bg-ocean-800/80 px-5 py-3 text-xs">
        <div className="text-ocean-100">
          Batch Contoh:{" "}
          <strong className="text-white">“120 kg tongkol grade A, 45 kg cakalang grade B”</strong>
        </div>
        <div className="flex items-center gap-3 font-semibold">
          <span className="text-teal-bright">
            {remainingKg === 0
              ? `Semua ${formatKg(totalActiveKg)} terkunci`
              : `Belum terkunci: ${formatKg(remainingKg)}`}
          </span>
          <span className="hidden text-ocean-200/80 sm:inline">|</span>
          <span className="hidden text-emerald-300 sm:inline">
            +{formatRupiah(deltaVsTengkulak)} vs tengkulak
          </span>
        </div>
      </div>

      <div className="space-y-3 p-5">
        {guardBanner && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-urgency-coral/55 bg-urgency-coral/15 px-4 py-3 text-xs leading-relaxed text-rose-100">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-urgency-coral" />
            <p className="font-medium">{guardBanner}</p>
          </div>
        )}

        <div className="space-y-2.5">
          {offers.map((offer) => {
            const style = STATUS_STYLE[offer.status];
            const isExpired = offer.status === "expired";
            return (
              <div
                key={offer.id}
                className={`rounded-2xl border px-4 py-3 transition ${
                  isExpired
                    ? "border-slate-500/30 bg-slate-900/50 opacity-70"
                    : "border-ocean-200/20 bg-ocean-800/65"
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-extrabold ${
                          isExpired ? "text-slate-300 line-through" : "text-white"
                        }`}
                      >
                        {offer.partner}
                      </span>
                      <span className="rounded-md bg-ocean-bright/85 px-2 py-0.5 text-[10px] font-bold text-white">
                        {offer.kindLabel}
                      </span>
                      <span className="text-[11px] text-ocean-200/80">
                        Kapasitas {formatKg(offer.capacityKg)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ocean-100/90">
                      <span>
                        {offer.species} Grade {offer.grade} ·{" "}
                        <strong className="text-white">{formatKg(offer.kg)}</strong>
                      </span>
                      <span className="text-ocean-300/60">·</span>
                      <span>
                        Tawaran{" "}
                        <strong className="text-white">{formatRupiah(offer.pricePerKg)}/kg</strong>
                      </span>
                      <span className="text-ocean-200/75">
                        (tengkulak {formatRupiah(offer.tengkulakPricePerKg)})
                      </span>
                    </div>
                    {offer.note && (
                      <p className="mt-1.5 text-[11px] font-medium text-teal-200">{offer.note}</p>
                    )}
                  </div>

                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border px-3 py-1 text-[11px] font-bold sm:self-center ${style.className}`}
                  >
                    {offer.status === "locked" && <Lock className="h-3 w-3" />}
                    {offer.status === "escalated" && <AlertTriangle className="h-3 w-3" />}
                    {offer.status === "adapted" && <RefreshCw className="h-3 w-3" />}
                    {style.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {stage === "locked" && (
          <div className="grid gap-3 rounded-2xl border border-lock-green/40 bg-lock-green/10 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200/85">
                Total Terkunci
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold tracking-tight tabular-nums text-white">
                {formatKg(totalActiveKg)}
              </p>
              <p className="text-[11px] text-emerald-100/80">Nol alokasi ganda (atomik DB)</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200/85">
                Estimasi Nilai Deal
              </p>
              <p className="mt-0.5 font-display text-xl font-extrabold tracking-tight tabular-nums text-white">
                {formatRupiah(dealValue)}
              </p>
              <p className="text-[11px] text-emerald-100/80">
                Pembanding tengkulak: {formatRupiah(tengkulakValue)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-200/85">
                Selisih vs Tengkulak
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 font-display text-xl font-extrabold tracking-tight tabular-nums text-emerald-300">
                <CheckCircle2 className="h-5 w-5 shrink-0" />+{formatRupiah(deltaVsTengkulak)}
              </p>
              <p className="text-[11px] text-emerald-100/80">Berdasarkan angka seed demo</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-ocean-200/15 bg-ocean-900 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-xs leading-relaxed text-ocean-100/90 lg:max-w-md">{logText}</p>
        <div className="flex flex-wrap items-center gap-2">
          {stage === "gate" && (
            <button
              type="button"
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-bright hover:text-ocean-900"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Setujui &amp; Kirim Penawaran
            </button>
          )}

          {stage === "offered" && (
            <>
              <button
                type="button"
                onClick={handleTestSpoof}
                className="inline-flex items-center gap-1.5 rounded-full border border-urgency-coral/55 bg-urgency-coral/15 px-3.5 py-2 text-xs font-bold text-rose-100 transition hover:bg-urgency-coral/30"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Uji Klaim Mitra
              </button>
              <button
                type="button"
                onClick={handleSimulateExpire}
                className="inline-flex items-center gap-1.5 rounded-full border border-ocean-200/35 bg-ocean-800 px-3.5 py-2 text-xs font-bold text-ocean-50 transition hover:bg-ocean-bright/40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Simulasi Mitra Diam (Adapt)
              </button>
              <button
                type="button"
                onClick={handleLockAll}
                className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white transition hover:bg-teal-bright hover:text-ocean-900"
              >
                <Lock className="h-3.5 w-3.5" />
                Kunci Semua Deal
              </button>
            </>
          )}

          {stage === "adapted" && (
            <button
              type="button"
              onClick={handleLockAll}
              className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white transition hover:bg-teal-bright hover:text-ocean-900"
            >
              <Lock className="h-3.5 w-3.5" />
              Kunci Deal Hasil Adaptasi
            </button>
          )}

          {stage === "locked" && (
            <WaterTransitionLink
              to={primaryCtaTo}
              className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-4 py-2 text-xs font-extrabold text-white transition hover:bg-teal-bright hover:text-ocean-900"
            >
              Coba di Aplikasi Asli
              <ArrowRight className="h-3.5 w-3.5" />
            </WaterTransitionLink>
          )}

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-full border border-ocean-200/25 bg-ocean-800/80 px-3 py-2 text-xs font-semibold text-ocean-100 transition hover:bg-ocean-600 hover:text-white"
            aria-label="Reset simulasi"
            title="Reset simulasi"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
