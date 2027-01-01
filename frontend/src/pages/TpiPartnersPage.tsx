import { Check, Copy, Link2, Plus, RefreshCw, Users } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { USE_MOCK } from "../lib/env";
import { api, extractApiError, unwrap } from "../lib/api";
import { createPartnerInvite, listPartnerInvites } from "../lib/invites";
import type {
  ApiEnvelope,
  Partner,
  PartnerGrade,
  PartnerInvite,
  PartnerInviteRow,
  PartnerKind,
} from "../types/api";

const KIND_OPTIONS: Array<{ value: PartnerKind; label: string }> = [
  { value: "resto", label: "Resto / rumah makan" },
  { value: "pasar", label: "Pasar / pedagang" },
  { value: "pengolah", label: "Pengolah" },
  { value: "umkm", label: "UMKM" },
];

const GRADE_OPTIONS: Array<{ value: PartnerGrade; label: string }> = [
  { value: "A", label: "A (segar, resto/pasar)" },
  { value: "B", label: "B (pengolah/UMKM)" },
  { value: "AB", label: "A dan B" },
];

const INVITE_STATUS_LABEL: Record<string, string> = {
  valid: "aktif",
  used: "terpakai",
  expired: "kedaluwarsa",
};

interface FormState {
  name: string;
  phone: string;
  email: string;
  kind: PartnerKind;
  grades: PartnerGrade;
  capacityKg: string;
  basePrice: string;
  yesterdayPrice: string;
  tengkulakPrice: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  phone: "",
  email: "",
  kind: "resto",
  grades: "A",
  capacityKg: "",
  basePrice: "",
  yesterdayPrice: "",
  tengkulakPrice: "",
};

function formatWaktu(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function optionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

/**
 * Halaman LPI `/tpi/mitra`: tambah mitra (form singkat) -> backend membuat data mitra
 * + link undangan sekali pakai yang dikirim ke WhatsApp mitra. Mitra klik link itu,
 * login Google, lalu akunnya otomatis tertaut ke data mitra.
 */
export function TpiPartnersPage() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    partner: Partner;
    invite: PartnerInvite;
  } | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [invites, setInvites] = useState<PartnerInviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (USE_MOCK) {
      setPartners([]);
      setInvites([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [partnersRes, inviteRows] = await Promise.all([
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        listPartnerInvites(),
      ]);
      setPartners(unwrap(partnersRes).items);
      setInvites(inviteRows);
    } catch (error: unknown) {
      setLoadError(extractApiError(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setCreated(null);

    const capacity = Number(form.capacityKg);
    const basePrice = Number(form.basePrice);
    if (!form.name.trim()) return setFormError("Nama mitra wajib diisi.");
    if (!form.phone.trim()) return setFormError("Nomor WhatsApp mitra wajib diisi.");
    if (!Number.isFinite(capacity) || capacity <= 0) {
      return setFormError("Kapasitas harian harus lebih dari 0 kg.");
    }
    if (!Number.isFinite(basePrice) || basePrice < 0) {
      return setFormError("Harga dasar harus berupa angka (Rp/kg).");
    }

    setSubmitting(true);
    try {
      const result = await createPartnerInvite({
        name: form.name.trim(),
        phone: form.phone.trim(),
        kind: form.kind,
        capacity_kg: capacity,
        grades: form.grades,
        base_price: Math.round(basePrice),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(optionalInt(form.yesterdayPrice) !== undefined
          ? { yesterday_price: optionalInt(form.yesterdayPrice) }
          : {}),
        ...(optionalInt(form.tengkulakPrice) !== undefined
          ? { tengkulak_price: optionalInt(form.tengkulakPrice) }
          : {}),
      });
      setCreated(result);
      setForm(EMPTY_FORM);
      void load();
    } catch (error: unknown) {
      setFormError(extractApiError(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1800);
    }
  };

  return (
    <div>
      <PageHeader
        title="Mitra & Undangan"
        description="Tambah mitra dengan data singkat, lalu sistem mengirim link undangan sekali pakai ke WhatsApp mitra. Mitra cukup login Google untuk mulai memakai dashboard-nya."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Muat ulang
          </button>
        }
      />

      {loadError && (
        <AlertBanner tone="error" message={loadError} onClose={() => setLoadError(null)} />
      )}
      {USE_MOCK && (
        <AlertBanner
          tone="warning"
          message="Frontend sedang memakai data mock (VITE_USE_MOCK=true); form tambah mitra hanya aktif memakai backend asli."
        />
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)] lg:col-span-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
              <Plus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ocean-900">Tambah Mitra</h2>
              <p className="text-xs text-slate-500">
                Link undangan dikirim ke WhatsApp mitra dan tampil di bawah.
              </p>
            </div>
          </div>

          {formError && (
            <div className="mt-4">
              <AlertBanner tone="error" message={formError} onClose={() => setFormError(null)} />
            </div>
          )}

          {created && (
            <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-bold text-emerald-900">
                {created.partner.name} ditambahkan — link undangan siap
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Link juga sudah dikirim ke WhatsApp mitra. Berlaku sampai{" "}
                {formatWaktu(created.invite.expires_at)}, sekali pakai.
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2">
                <Link2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-700">
                  {created.invite.url}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy(`new:${created.invite.id}`, created.invite.url)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedKey === `new:${created.invite.id}` ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Salin
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <form onSubmit={(e) => void submit(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="mitra-name" className="block text-sm font-semibold text-slate-700">
                Nama mitra
              </label>
              <input
                id="mitra-name"
                required
                value={form.name}
                onChange={(e) => update("name", e.target.value)}
                placeholder="Resto Bahari"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="mitra-phone" className="block text-sm font-semibold text-slate-700">
                  Nomor WhatsApp
                </label>
                <input
                  id="mitra-phone"
                  required
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
              <div>
                <label htmlFor="mitra-email" className="block text-sm font-semibold text-slate-700">
                  Email <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  id="mitra-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="mitra@email.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="mitra-kind" className="block text-sm font-semibold text-slate-700">
                  Jenis mitra
                </label>
                <select
                  id="mitra-kind"
                  value={form.kind}
                  onChange={(e) => update("kind", e.target.value as PartnerKind)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                >
                  {KIND_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="mitra-grades"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Grade diterima
                </label>
                <select
                  id="mitra-grades"
                  value={form.grades}
                  onChange={(e) => update("grades", e.target.value as PartnerGrade)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                >
                  {GRADE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="mitra-capacity"
                  className="block text-sm font-semibold text-slate-700"
                >
                  Kapasitas (kg/hari)
                </label>
                <input
                  id="mitra-capacity"
                  required
                  inputMode="numeric"
                  value={form.capacityKg}
                  onChange={(e) => update("capacityKg", e.target.value)}
                  placeholder="60"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
              <div>
                <label htmlFor="mitra-base" className="block text-sm font-semibold text-slate-700">
                  Harga dasar (Rp/kg)
                </label>
                <input
                  id="mitra-base"
                  required
                  inputMode="numeric"
                  value={form.basePrice}
                  onChange={(e) => update("basePrice", e.target.value)}
                  placeholder="30000"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                />
              </div>
            </div>

            <details className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                Harga pembanding (opsional)
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="mitra-yesterday"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Harga kemarin (Rp/kg)
                  </label>
                  <input
                    id="mitra-yesterday"
                    inputMode="numeric"
                    value={form.yesterdayPrice}
                    onChange={(e) => update("yesterdayPrice", e.target.value)}
                    placeholder="= harga dasar"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mitra-tengkulak"
                    className="block text-xs font-semibold text-slate-600"
                  >
                    Harga tengkulak (Rp/kg)
                  </label>
                  <input
                    id="mitra-tengkulak"
                    inputMode="numeric"
                    value={form.tengkulakPrice}
                    onChange={(e) => update("tengkulakPrice", e.target.value)}
                    placeholder="= harga dasar"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
                  />
                </div>
              </div>
            </details>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-gradient-to-r from-ocean-600 to-lagoon-teal px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
            >
              {submitting ? "Menyimpan & mengirim link..." : "Tambah mitra & kirim link undangan"}
            </button>
          </form>
        </section>

        <section className="space-y-6 lg:col-span-3">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
                <Link2 className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-ocean-900">Undangan Mitra</h2>
                <p className="text-xs text-slate-500">
                  Link sekali pakai yang sudah dikirim ke WhatsApp mitra.
                </p>
              </div>
            </div>

            {loading ? (
              <p className="mt-4 text-sm text-slate-500">Memuat undangan...</p>
            ) : invites.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                Belum ada undangan. Tambah mitra lewat form untuk membuat link pertama.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {invites.map((invite) => (
                  <li
                    key={invite.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {invite.partner_name}
                        </p>
                        <StatusBadge
                          value={invite.status}
                          label={INVITE_STATUS_LABEL[invite.status] ?? invite.status}
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Berlaku sampai {formatWaktu(invite.expires_at)}
                        {invite.used_at ? ` · dipakai ${formatWaktu(invite.used_at)}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(invite.id, invite.url)}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      {copiedKey === invite.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Salin link
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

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
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {partner.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {partner.kind} · grade {partner.grades.join("/")} · {partner.capacity_kg}{" "}
                        kg/hari · Rp{partner.base_price}/kg
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
