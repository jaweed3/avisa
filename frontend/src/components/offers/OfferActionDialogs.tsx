import { AlertTriangle, Bot, CheckCircle2, RotateCcw, Wrench, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatKg, formatRupiah, shortCode } from "../../lib/format";
import type { DemandBoardRow, OfferRecord, Partner } from "../../types/api";

interface NegotiationDecisionDialogProps {
  offer: OfferRecord;
  partner: Partner | undefined;
  decision: "accept" | "reject";
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

function formatDelta(diff: number): string {
  const prefix = diff > 0 ? "+" : diff < 0 ? "-" : "±";
  return `${prefix}${formatRupiah(Math.abs(diff))}`;
}

export function NegotiationDecisionDialog({
  offer,
  partner,
  decision,
  busy,
  onClose,
  onConfirm,
}: NegotiationDecisionDialogProps) {
  const [ackFloor, setAckFloor] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const negoKg = offer.negotiated_kg ?? offer.kg;
  const negoPrice = offer.negotiated_price_per_kg ?? offer.price_per_kg;
  const diffPrice = negoPrice - offer.price_per_kg;
  const diffKg = Number((negoKg - offer.kg).toFixed(2));
  const tengkulakPrice = partner?.tengkulak_price ?? null;
  const isBelowFloor =
    decision === "accept" && tengkulakPrice !== null && negoPrice < tengkulakPrice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Konfirmasi Keputusan Eskalasi Nego"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full max-w-lg overflow-hidden rounded-3xl border bg-white p-6 shadow-2xl ${
          decision === "accept" ? "border-emerald-200" : "border-rose-200"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
              decision === "accept"
                ? "bg-emerald-100 text-emerald-700"
                : "bg-rose-100 text-rose-700"
            }`}
          >
            {decision === "accept" ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <XCircle className="h-5 w-5" />
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          {decision === "accept" ? "Setujui Usulan Negosiasi?" : "Tolak Usulan Negosiasi?"}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Penawaran <strong className="font-mono text-slate-900">{shortCode(offer.id)}</strong>{" "}
          untuk <strong className="text-slate-900">{partner?.name ?? offer.partner_id}</strong> (
          <span className="capitalize">{offer.species ?? shortCode(offer.batch_id)}</span>
          {offer.grade ? ` · Grade ${offer.grade}` : ""}).
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs tabular-nums">
          <div>
            <p className="font-semibold uppercase tracking-wide text-slate-500">Tawaran Awal</p>
            <p className="mt-1 text-sm font-bold text-slate-900">
              {formatRupiah(offer.price_per_kg)}
            </p>
            <p className="text-slate-600">
              {formatKg(offer.kg)} · {formatRupiah(Math.round(offer.kg * offer.price_per_kg))}
            </p>
          </div>
          <div className="border-l border-slate-200 pl-3">
            <p className="font-semibold uppercase tracking-wide text-amber-700">Usul Nego Mitra</p>
            <p className="mt-1 text-sm font-bold text-ocean-900">{formatRupiah(negoPrice)}</p>
            <p className="text-slate-600">
              {formatKg(negoKg)} · {formatRupiah(Math.round(negoKg * negoPrice))}
            </p>
          </div>
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px]">
            <span
              className={
                diffPrice >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"
              }
            >
              Selisih harga: {formatDelta(diffPrice)}/kg
              {diffKg !== 0 ? ` · Selisih berat: ${diffKg > 0 ? "+" : ""}${diffKg} kg` : ""}
            </span>
            {tengkulakPrice !== null && (
              <span className="text-slate-500">Tengkulak: {formatRupiah(tengkulakPrice)}</span>
            )}
          </div>
        </div>

        {decision === "accept" ? (
          <p className="mt-3 text-xs text-slate-600">
            Menyetujui nego akan langsung mengunci transaksi di harga nego dan menerbitkan{" "}
            <strong>tiket ambil (AVS-XXXX)</strong> di Transaksi &amp; Piutang.
          </p>
        ) : (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Status penawaran menjadi <strong>Ditolak</strong> dan kapasitas mitra dilepas. Setelah
            itu Anda dapat langsung klik <strong>Alihkan</strong> untuk mengirim stok ke mitra
            pengganti (otomatis atau manual).
          </p>
        )}

        {isBelowFloor && (
          <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <p className="flex items-center gap-1.5 font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Harga nego di bawah patokan tengkulak ({formatRupiah(tengkulakPrice!)})
            </p>
            <label className="mt-2 flex cursor-pointer items-start gap-2 font-medium">
              <input
                type="checkbox"
                checked={ackFloor}
                onChange={(e) => setAckFloor(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-rose-600"
              />
              <span>
                Saya tetap menyetujui transaksi di bawah harga tengkulak untuk kondisi stok saat
                ini.
              </span>
            </label>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy || (isBelowFloor && !ackFloor)}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
              decision === "accept"
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            {busy
              ? "Memproses..."
              : decision === "accept"
                ? "Ya, Setujui & Kunci Deal"
                : "Ya, Tolak Nego"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface RedistributeOfferModalProps {
  offer: OfferRecord;
  sourcePartnerName: string;
  partners: Partner[];
  demands: DemandBoardRow[];
  busy: boolean;
  onClose: () => void;
  onSubmitAuto: () => void;
  onSubmitManual: (payload: { partner_id: string; kg: number; price_per_kg: number }) => void;
}

export function RedistributeOfferModal({
  offer,
  sourcePartnerName,
  partners,
  demands,
  busy,
  onClose,
  onSubmitAuto,
  onSubmitManual,
}: RedistributeOfferModalProps) {
  const [mode, setMode] = useState<"auto" | "manual">("auto");

  const partnerFreeMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of partners) {
      const row = demands.find((d) => d.demand.partner_id === p.id);
      map.set(p.id, row ? Math.max(0, row.capacity_free_kg) : p.capacity_kg);
    }
    return map;
  }, [partners, demands]);

  const grade = offer.grade ?? "A";
  const compatiblePartners = useMemo(
    () => partners.filter((p) => p.grades.includes(grade)),
    [partners, grade],
  );
  const autoCandidate = useMemo(
    () =>
      compatiblePartners
        .filter((p) => p.id !== offer.partner_id && (partnerFreeMap.get(p.id) ?? 0) >= offer.kg)
        .sort((a, b) => b.base_price - a.base_price)[0] ?? null,
    [compatiblePartners, offer.partner_id, offer.kg, partnerFreeMap],
  );

  const defaultManualPartner =
    autoCandidate ??
    compatiblePartners.find(
      (p) => p.id !== offer.partner_id && (partnerFreeMap.get(p.id) ?? 0) > 0,
    ) ??
    compatiblePartners[0];

  const [partnerId, setPartnerId] = useState(defaultManualPartner?.id ?? "");
  const [kgInput, setKgInput] = useState(() => {
    const free = defaultManualPartner ? (partnerFreeMap.get(defaultManualPartner.id) ?? 0) : 0;
    const suggested = free > 0 ? Math.min(offer.kg, free) : offer.kg;
    return String(Number(suggested.toFixed(1)));
  });
  const [priceInput, setPriceInput] = useState(
    String(defaultManualPartner?.base_price ?? offer.price_per_kg),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const selectedPartner = partners.find((p) => p.id === partnerId);
  const freeKg = selectedPartner ? (partnerFreeMap.get(selectedPartner.id) ?? 0) : 0;
  const kgNum = Number(kgInput);
  const priceNum = Number(priceInput);
  const manualError = !selectedPartner
    ? "Pilih mitra pengganti."
    : !Number.isFinite(kgNum) || kgNum <= 0
      ? "Berat harus > 0 kg."
      : kgNum > freeKg
        ? `Melebihi sisa kapasitas ${selectedPartner.name} (${formatKg(freeKg)}).`
        : !Number.isFinite(priceNum) || priceNum <= 0
          ? "Harga tawaran harus > 0."
          : null;
  const isBelowFloor =
    selectedPartner &&
    Number.isFinite(priceNum) &&
    priceNum > 0 &&
    priceNum < selectedPartner.tengkulak_price;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ocean-900/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Alihkan Ulang Penawaran"
    >
      <button
        type="button"
        aria-label="Tutup dialog"
        className="fixed inset-0 cursor-default"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-3xl border border-ocean-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ocean-100 text-ocean-700">
            <RotateCcw className="h-5 w-5" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-lg font-bold text-ocean-900">
          Alihkan Penawaran ({shortCode(offer.id)})
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Sumber: <strong>{sourcePartnerName}</strong> ·{" "}
          <span className="capitalize">{offer.species ?? shortCode(offer.batch_id)}</span> Grade{" "}
          {grade} · <strong>{formatKg(offer.kg)}</strong>.
        </p>

        <div className="mt-4 inline-flex w-full rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode("auto")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "auto" ? "bg-white text-ocean-900 shadow-xs" : "text-slate-600"
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            Otomatis
          </button>
          <button
            type="button"
            onClick={() => setMode("manual")}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "manual" ? "bg-white text-ocean-900 shadow-xs" : "text-slate-600"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            Pilih Mitra Manual
          </button>
        </div>

        {mode === "auto" ? (
          <div className="mt-4 space-y-3">
            {autoCandidate ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                <p className="font-semibold">Kandidat terbaik ditemukan:</p>
                <p className="mt-1 text-sm font-bold text-ocean-900">
                  {autoCandidate.name} · {formatKg(offer.kg)} @{" "}
                  {formatRupiah(autoCandidate.base_price)}
                </p>
                <p className="mt-0.5 text-emerald-800">
                  Grade {grade} cocok · sisa kapasitas bebas{" "}
                  {formatKg(partnerFreeMap.get(autoCandidate.id) ?? 0)}.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                Belum ada mitra <strong>Grade {grade}</strong> lain dengan kapasitas bebas ≥{" "}
                <strong>{formatKg(offer.kg)}</strong>. Gunakan tab{" "}
                <strong>Pilih Mitra Manual</strong> untuk menyesuaikan berat atau memilih mitra.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || !autoCandidate}
                onClick={onSubmitAuto}
                className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Mengalihkan..." : "Alihkan Otomatis"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Mitra Pengganti (Grade {grade})
              </label>
              <select
                value={partnerId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setPartnerId(nextId);
                  const nextP = partners.find((p) => p.id === nextId);
                  if (nextP) setPriceInput(String(nextP.base_price));
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              >
                {compatiblePartners.map((p) => {
                  const needKg = partnerFreeMap.get(p.id) ?? 0;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — {needKg > 0 ? `butuh ${formatKg(needKg)}` : "kuota penuh"}
                      {p.id === offer.partner_id ? " (mitra sebelumnya)" : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Berat (kg)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  value={kgInput}
                  onChange={(e) => setKgInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Harga / kg (Rp)
                </label>
                <input
                  type="number"
                  step={500}
                  min={1000}
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
            </div>

            {selectedPartner && (
              <p className="text-[11px] tabular-nums text-slate-500">
                Patokan {selectedPartner.name}: Kemarin{" "}
                {formatRupiah(selectedPartner.yesterday_price)} · Tengkulak{" "}
                {formatRupiah(selectedPartner.tengkulak_price)}
              </p>
            )}

            {isBelowFloor && (
              <p className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Harga di bawah harga tengkulak ({formatRupiah(selectedPartner!.tengkulak_price)}).
              </p>
            )}

            {manualError && <p className="text-xs font-semibold text-rose-700">{manualError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || Boolean(manualError)}
                onClick={() => {
                  if (!manualError && selectedPartner) {
                    onSubmitManual({
                      partner_id: selectedPartner.id,
                      kg: kgNum,
                      price_per_kg: Math.round(priceNum),
                    });
                  }
                }}
                className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Mengalihkan..." : "Kirim ke Mitra Ini"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
