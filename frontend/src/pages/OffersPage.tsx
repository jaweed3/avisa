import { Clock, RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  NegotiationDecisionDialog,
  RedistributeOfferModal,
} from "../components/offers/OfferActionDialogs";
import { OffersTable } from "../components/offers/OffersTable";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { PhotoPreviewModal } from "../components/ui/PhotoPreviewModal";
import { StatCard } from "../components/ui/StatCard";
import { extractApiError } from "../lib/api";
import { formatKg, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { OfferRecord, OfferStatus } from "../types/api";

const FILTER_OPTIONS: Array<{ value: OfferStatus | "all"; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "sent", label: "Menunggu" },
  { value: "negotiating", label: "Eskalasi Nego" },
  { value: "accepted", label: "Diterima" },
  { value: "rejected", label: "Ditolak" },
  { value: "expired", label: "Kedaluwarsa" },
];

export function OffersPage() {
  const {
    offers,
    partners,
    demands,
    loading,
    error,
    loadOffers,
    expireOffers,
    redistributeOffer,
    decideNegotiation,
    clearError,
  } = useBoardStore();

  const [statusFilter, setStatusFilter] = useState<OfferStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [decisionTarget, setDecisionTarget] = useState<{
    offer: OfferRecord;
    decision: "accept" | "reject";
  } | null>(null);
  const [redistTarget, setRedistTarget] = useState<OfferRecord | null>(null);
  const [previewOffer, setPreviewOffer] = useState<OfferRecord | null>(null);

  // Selalu muat seluruh offer agar counter badge sidebar tetap akurat saat memfilter status.
  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const getPartnerName = (partnerId: string) =>
    partners.find((p) => p.id === partnerId)?.name ?? partnerId;

  const sentCount = offers.filter((o) => o.status === "sent").length;
  const negoCount = offers.filter((o) => o.status === "negotiating").length;
  const acceptedCount = offers.filter((o) => o.status === "accepted").length;
  const needsRedistCount = offers.filter(
    (o) => (o.status === "rejected" || o.status === "expired") && !o.redistributed_offer_id,
  ).length;

  const filteredOffers = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return offers.filter((offer) => {
      if (statusFilter !== "all" && offer.status !== statusFilter) return false;
      if (!trimmed) return true;
      return (
        getPartnerName(offer.partner_id).toLowerCase().includes(trimmed) ||
        (offer.species ?? "").toLowerCase().includes(trimmed) ||
        shortCode(offer.id).toLowerCase().includes(trimmed)
      );
    });
  }, [offers, partners, statusFilter, query]);

  const handleExpire = async () => {
    setBusyId("expire");
    setNotice(null);
    try {
      const count = await expireOffers();
      setNotice({
        tone: "success",
        message:
          count > 0
            ? `${count} penawaran yang melewati deadline diproses & dialihkan otomatis bila ada kandidat cocok.`
            : "Belum ada penawaran aktif yang melewati batas waktu.",
      });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDecision = async () => {
    if (!decisionTarget) return;
    setBusyId(decisionTarget.offer.id);
    setNotice(null);
    try {
      const data = await decideNegotiation(decisionTarget.offer.id, decisionTarget.decision);
      setNotice({ tone: "success", message: data.next });
      setDecisionTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleRedistribute = async (
    offer: OfferRecord,
    manual?: { partner_id: string; kg: number; price_per_kg: number },
  ) => {
    setBusyId(`redist:${offer.id}`);
    setNotice(null);
    try {
      const result = await redistributeOffer(offer.id, manual);
      setNotice({
        tone: result.redistributed ? "success" : "error",
        message: result.redistributed
          ? `Stok dialihkan ke ${result.redistributed.partner_name} (${formatKg(result.redistributed.kg)}).`
          : result.message,
      });
      if (result.redistributed) setRedistTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Daftar Penawaran & Status Mitra"
        description="Pantau tanggapan mitra, hitung mundur deadline, putuskan eskalasi nego, atau alihkan ulang stok secara otomatis maupun manual."
        actions={
          <>
            <button
              type="button"
              disabled={busyId === "expire"}
              onClick={() => void handleExpire()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60 sm:text-sm"
            >
              <Clock className="h-4 w-4" />
              Proses Kedaluwarsa
            </button>
            <button
              type="button"
              onClick={() => void loadOffers()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Muat ulang
            </button>
          </>
        }
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Menunggu Tanggapan"
          value={String(sentCount)}
          hint="Penawaran aktif dikirim ke mitra"
          tone="accent"
        />
        <StatCard
          label="Eskalasi Nego"
          value={String(negoCount)}
          hint={negoCount > 0 ? "Perlu keputusan pelelang" : "Tidak ada nego tertunda"}
          tone={negoCount > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Diterima (Deal)"
          value={String(acceptedCount)}
          hint="Transaksi terkunci & tiket terbit"
        />
        <StatCard
          label="Perlu Dialihkan"
          value={String(needsRedistCount)}
          hint="Ditolak / kedaluwarsa belum dialihkan"
        />
      </div>

      {/* Filter & Search */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const count =
              opt.value === "all"
                ? offers.length
                : offers.filter((o) => o.status === opt.value).length;
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-ocean-600 bg-ocean-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-ocean-200 hover:bg-ocean-50"
                }`}
              >
                {opt.label}
                <span
                  className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 font-sans text-[11px] font-semibold leading-none tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[200px] sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari ikan, mitra, kode..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          />
        </div>
      </div>

      {filteredOffers.length === 0 ? (
        <EmptyState
          title="Belum ada penawaran pada filter ini"
          description="Setujui rencana alokasi untuk menerbitkan penawaran ke mitra, atau ubah filter pencarian."
        />
      ) : (
        <OffersTable
          offers={filteredOffers}
          nowMs={nowMs}
          busyId={busyId}
          getPartnerName={getPartnerName}
          onPreviewPhoto={setPreviewOffer}
          onRequestDecision={(offer, decision) => setDecisionTarget({ offer, decision })}
          onRequestRedistribute={setRedistTarget}
        />
      )}

      {decisionTarget && (
        <NegotiationDecisionDialog
          offer={decisionTarget.offer}
          partner={partners.find((p) => p.id === decisionTarget.offer.partner_id)}
          decision={decisionTarget.decision}
          busy={busyId === decisionTarget.offer.id}
          onClose={() => setDecisionTarget(null)}
          onConfirm={() => void handleConfirmDecision()}
        />
      )}

      {redistTarget && (
        <RedistributeOfferModal
          offer={redistTarget}
          sourcePartnerName={getPartnerName(redistTarget.partner_id)}
          partners={partners}
          demands={demands}
          busy={busyId === `redist:${redistTarget.id}`}
          onClose={() => setRedistTarget(null)}
          onSubmitAuto={() => void handleRedistribute(redistTarget)}
          onSubmitManual={(manual) => void handleRedistribute(redistTarget, manual)}
        />
      )}

      {previewOffer && previewOffer.photos && previewOffer.photos.length > 0 && (
        <PhotoPreviewModal
          photos={previewOffer.photos}
          title={`${previewOffer.species ?? shortCode(previewOffer.batch_id)} · Grade ${previewOffer.grade ?? "-"}`}
          subtitle={previewOffer.origin_label ?? undefined}
          note={previewOffer.condition_note ?? undefined}
          onClose={() => setPreviewOffer(null)}
        />
      )}
    </div>
  );
}
