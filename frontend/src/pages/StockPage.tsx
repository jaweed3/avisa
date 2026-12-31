import { MessageSquarePlus, Plus, RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  DeleteBatchDialog,
  DowngradeBatchDialog,
  type DeleteBatchTarget,
} from "../components/stock/StockActionDialogs";
import { StockFormModal, type StockFormPayload } from "../components/stock/StockFormModal";
import { StockTable } from "../components/stock/StockTable";
import { AlertBanner } from "../components/ui/AlertBanner";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { PhotoPreviewModal } from "../components/ui/PhotoPreviewModal";
import { StatCard } from "../components/ui/StatCard";
import { extractApiError } from "../lib/api";
import { getDeleteWindowSecondsLeft } from "../lib/batchDeleteWindow";
import { formatKg, shortCode } from "../lib/format";
import { useBoardStore } from "../stores/board.store";
import type { BatchInput, SupplyItem } from "../types/api";

type StockFilter = "all" | "gradeA" | "gradeB" | "remaining" | "critical" | "allocated" | "expired";
type StockSort = "urgency" | "weight" | "remaining" | "newest";

const FILTER_LABELS: Array<{ key: StockFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "gradeA", label: "Grade A" },
  { key: "gradeB", label: "Grade B" },
  { key: "remaining", label: "Belum Habis" },
  { key: "critical", label: "Kritis / Segera" },
  { key: "allocated", label: "Teralokasi" },
  { key: "expired", label: "Kedaluwarsa" },
];

function matchFilter(item: SupplyItem, filter: StockFilter): boolean {
  switch (filter) {
    case "gradeA":
      return item.batch.grade === "A";
    case "gradeB":
      return item.batch.grade === "B";
    case "remaining":
      return item.remaining_kg > 0 && item.batch.status !== "expired";
    case "critical":
      return (
        (item.urgency === "kritis" || item.urgency === "segera") && item.batch.status !== "expired"
      );
    case "allocated":
      return item.remaining_kg === 0 || item.batch.status === "allocated";
    case "expired":
      return item.batch.status === "expired";
    default:
      return true;
  }
}

export function StockPage() {
  const {
    supply,
    loading,
    error,
    loadSupply,
    createBatch,
    updateBatch,
    downgradeBatch,
    deleteBatch,
    clearError,
  } = useBoardStore();

  const [filter, setFilter] = useState<StockFilter>("all");
  const [sortBy, setSortBy] = useState<StockSort>("urgency");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [formState, setFormState] = useState<{ mode: "create" | "edit"; item?: SupplyItem } | null>(
    null,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [downgradeItem, setDowngradeItem] = useState<SupplyItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteBatchTarget | null>(null);
  const [previewItem, setPreviewItem] = useState<SupplyItem | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    void loadSupply();
  }, [loadSupply]);

  useEffect(() => {
    const checkActive = (ts: number) =>
      supply.some(
        (i) => i.allocated_kg === 0 && getDeleteWindowSecondsLeft(i.batch.created_at, ts) > 0,
      ) || Boolean(deleteTarget && getDeleteWindowSecondsLeft(deleteTarget.created_at, ts) > 0);

    if (!checkActive(Date.now())) return;
    const timer = window.setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      if (!checkActive(next)) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [supply, deleteTarget]);

  const totalKg = supply.reduce((sum, i) => sum + i.batch.kg, 0);
  const readyKg = supply
    .filter((i) => i.batch.status !== "expired")
    .reduce((sum, i) => sum + i.remaining_kg, 0);
  const urgentCount = supply.filter(
    (i) => (i.urgency === "kritis" || i.urgency === "segera") && i.batch.status !== "expired",
  ).length;
  const gradeAKg = supply
    .filter((i) => i.batch.grade === "A")
    .reduce((sum, i) => sum + i.batch.kg, 0);
  const gradeBKg = supply
    .filter((i) => i.batch.grade === "B")
    .reduce((sum, i) => sum + i.batch.kg, 0);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const list = supply.filter((item) => {
      if (!matchFilter(item, filter)) return false;
      if (!trimmed) return true;
      return (
        item.batch.species.toLowerCase().includes(trimmed) ||
        shortCode(item.batch.id).toLowerCase().includes(trimmed) ||
        (item.batch.origin_label ?? "").toLowerCase().includes(trimmed)
      );
    });
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "weight":
          return b.batch.kg - a.batch.kg;
        case "remaining":
          return b.remaining_kg - a.remaining_kg;
        case "newest":
          return new Date(b.batch.created_at).getTime() - new Date(a.batch.created_at).getTime();
        default:
          return a.freshness_minutes_left - b.freshness_minutes_left;
      }
    });
  }, [supply, filter, query, sortBy]);

  const handleSaveForm = async (payload: StockFormPayload) => {
    if (!formState) return;
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      if (formState.mode === "create") {
        const clean: BatchInput = {
          species: payload.species,
          kg: payload.kg,
          grade: payload.grade,
          ice: payload.ice,
          ...(typeof payload.ask_price_per_kg === "number"
            ? { ask_price_per_kg: payload.ask_price_per_kg }
            : {}),
          ...(payload.origin_label ? { origin_label: payload.origin_label } : {}),
          ...(payload.condition_note ? { condition_note: payload.condition_note } : {}),
          ...(payload.photos && payload.photos.length > 0 ? { photos: payload.photos } : {}),
        };
        await createBatch(clean);
        setNowMs(Date.now());
        setNotice({
          tone: "success",
          message: `Batch ${payload.species} (${formatKg(payload.kg)}) berhasil ditambahkan. Jika salah input, batch bisa dihapus dalam 1 menit pertama.`,
        });
      } else if (formState.item) {
        await updateBatch(formState.item.batch.id, {
          species: payload.species,
          kg: payload.kg,
          ice: payload.ice,
          ask_price_per_kg: payload.ask_price_per_kg ?? null,
          origin_label: payload.origin_label,
          condition_note: payload.condition_note,
          photos: payload.photos,
        });
        setNotice({
          tone: "success",
          message: `Batch ${payload.species} (${shortCode(formState.item.batch.id)}) berhasil diperbarui.`,
        });
      }
      setFormState(null);
    } catch (err) {
      setFormError(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDowngrade = async () => {
    if (!downgradeItem) return;
    setBusy(true);
    setNotice(null);
    try {
      const msg = await downgradeBatch(downgradeItem.batch.id);
      setNotice({ tone: "success", message: msg });
      setDowngradeItem(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (getDeleteWindowSecondsLeft(deleteTarget.created_at, Date.now()) <= 0) {
      setNowMs(Date.now());
      setNotice({
        tone: "error",
        message: "Batas waktu hapus 1 menit pertama sudah lewat.",
      });
      setDeleteTarget(null);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await deleteBatch(deleteTarget.id);
      setNotice({
        tone: "success",
        message: `Batch ${deleteTarget.species} (${shortCode(deleteTarget.id)}) dihapus.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Kelola Stok Tangkapan"
        description="Tambah stok manual, perbarui kondisi es/harga/foto, turunkan grade saat mutu jatuh, atau hapus batch salah input dalam 1 menit pertama."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setFormState({ mode: "create" });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ocean-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700"
            >
              <Plus className="h-4 w-4" />
              Tambah Stok
            </button>
            <Link
              to="/tpi/intake"
              className="inline-flex items-center gap-1.5 rounded-xl border border-ocean-200 bg-ocean-50 px-3 py-2 text-sm font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Chat AI
            </Link>
            <button
              type="button"
              onClick={() => void loadSupply()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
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
          label="Total Stok Hari Ini"
          value={formatKg(totalKg)}
          hint={`${supply.length} batch tercatat`}
          tone="accent"
        />
        <StatCard
          label="Siap Dialokasikan"
          value={formatKg(readyKg)}
          hint={readyKg > 0 ? "Tersedia untuk rencana alokasi" : "Seluruh stok aktif teralokasi"}
        />
        <StatCard
          label="Kritis / Segera"
          value={String(urgentCount)}
          hint={urgentCount > 0 ? "Prioritaskan alokasi / turun grade" : "Semua stok masih aman"}
          tone={urgentCount > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Komposisi Grade"
          value={`${formatKg(gradeAKg)} / ${formatKg(gradeBKg)}`}
          hint="Grade A (resto/pasar) · Grade B (pengolah)"
        />
      </div>

      {/* Toolbar search, filter, sort */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_LABELS.map((opt) => {
            const count = supply.filter((item) => matchFilter(item, opt.key)).length;
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-ocean-600 bg-ocean-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-ocean-200 hover:bg-ocean-50"
                }`}
              >
                {opt.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari ikan, kode, kapal..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100 sm:w-60"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as StockSort)}
            aria-label="Urutkan stok"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
          >
            <option value="urgency">Paling Mendesak</option>
            <option value="remaining">Sisa Terbanyak</option>
            <option value="weight">Berat Terbesar</option>
            <option value="newest">Terbaru</option>
          </select>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          title="Tidak ada batch pada filter ini"
          description="Ubah filter/pencarian, atau tambahkan stok baru lewat tombol Tambah Stok atau Chat AI."
        />
      ) : (
        <StockTable
          items={filteredItems}
          nowMs={nowMs}
          onPreviewPhoto={setPreviewItem}
          onEdit={(item) => {
            setFormError(null);
            setFormState({ mode: "edit", item });
          }}
          onDowngrade={setDowngradeItem}
          onDelete={(item) => {
            setNowMs(Date.now());
            setDeleteTarget({
              id: item.batch.id,
              species: item.batch.species,
              kg: item.batch.kg,
              created_at: item.batch.created_at,
            });
          }}
        />
      )}

      {formState && (
        <StockFormModal
          mode={formState.mode}
          item={formState.item}
          busy={busy}
          error={formError}
          onClose={() => setFormState(null)}
          onSubmit={(payload) => void handleSaveForm(payload)}
        />
      )}

      {downgradeItem && (
        <DowngradeBatchDialog
          item={downgradeItem}
          busy={busy}
          onClose={() => setDowngradeItem(null)}
          onConfirm={() => void handleConfirmDowngrade()}
        />
      )}

      {deleteTarget && (
        <DeleteBatchDialog
          target={deleteTarget}
          nowMs={nowMs}
          busy={busy}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}

      {previewItem && previewItem.batch.photos && (
        <PhotoPreviewModal
          photos={previewItem.batch.photos}
          title={`${previewItem.batch.species} · Grade ${previewItem.batch.grade}`}
          subtitle={previewItem.batch.origin_label ?? undefined}
          note={previewItem.batch.condition_note ?? undefined}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </div>
  );
}
