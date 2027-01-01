import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { extractApiError } from "../../lib/api";
import { createPartnerInvite } from "../../lib/invites";
import type { Partner, PartnerGrade, PartnerInvite, PartnerKind } from "../../types/api";
import { AlertBanner } from "../ui/AlertBanner";
import { PartnerComparisonFields } from "./PartnerComparisonFields";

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

const INPUT_CLASS =
  "mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm transition focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100";
const SELECT_CLASS = `${INPUT_CLASS} bg-white`;
const LABEL_CLASS = "block text-sm font-semibold text-slate-700";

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

/** Angka opsional dari input teks; kosong/tidak valid -> undefined. */
function optionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? Math.round(value) : undefined;
}

/** Validasi ringan sisi klien sebelum memanggil backend; backend tetap memvalidasi ulang. */
function validate(form: FormState): string | null {
  if (!form.name.trim()) return "Nama mitra wajib diisi.";
  if (!form.phone.trim()) return "Nomor WhatsApp mitra wajib diisi.";
  const capacity = Number(form.capacityKg);
  if (!Number.isFinite(capacity) || capacity <= 0) {
    return "Kapasitas harian harus lebih dari 0 kg.";
  }
  const basePrice = Number(form.basePrice);
  if (!form.basePrice.trim() || !Number.isFinite(basePrice) || basePrice < 0) {
    return "Harga dasar harus berupa angka (Rp/kg).";
  }
  return null;
}

export interface CreatedPartnerInvite {
  partner: Partner;
  invite: PartnerInvite;
}

interface PartnerInviteFormProps {
  onCreated: (result: CreatedPartnerInvite) => void;
}

/** Form LPI "Tambah Mitra": buat mitra + kirim link undangan sekali pakai ke WhatsApp. */
export function PartnerInviteForm({ onCreated }: PartnerInviteFormProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const invalid = validate(form);
    if (invalid) {
      setFormError(invalid);
      return;
    }

    setSubmitting(true);
    try {
      const yesterday = optionalInt(form.yesterdayPrice);
      const tengkulak = optionalInt(form.tengkulakPrice);
      const result = await createPartnerInvite({
        name: form.name.trim(),
        phone: form.phone.trim(),
        kind: form.kind,
        capacity_kg: Number(form.capacityKg),
        grades: form.grades,
        base_price: Math.round(Number(form.basePrice)),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        ...(yesterday !== undefined ? { yesterday_price: yesterday } : {}),
        ...(tengkulak !== undefined ? { tengkulak_price: tengkulak } : {}),
      });
      setForm(EMPTY_FORM);
      onCreated(result);
    } catch (error: unknown) {
      setFormError(extractApiError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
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

      <form onSubmit={(e) => void submit(e)} className="mt-5 space-y-4">
        <div>
          <label htmlFor="mitra-name" className={LABEL_CLASS}>
            Nama mitra
          </label>
          <input
            id="mitra-name"
            required
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            placeholder="Resto Bahari"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="mitra-phone" className={LABEL_CLASS}>
              Nomor WhatsApp
            </label>
            <input
              id="mitra-phone"
              required
              inputMode="tel"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              placeholder="0812xxxxxxxx"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="mitra-email" className={LABEL_CLASS}>
              Email <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              id="mitra-email"
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              placeholder="mitra@email.com"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="mitra-kind" className={LABEL_CLASS}>
              Jenis mitra
            </label>
            <select
              id="mitra-kind"
              value={form.kind}
              onChange={(e) => update("kind", e.target.value as PartnerKind)}
              className={SELECT_CLASS}
            >
              {KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mitra-grades" className={LABEL_CLASS}>
              Grade diterima
            </label>
            <select
              id="mitra-grades"
              value={form.grades}
              onChange={(e) => update("grades", e.target.value as PartnerGrade)}
              className={SELECT_CLASS}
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
            <label htmlFor="mitra-capacity" className={LABEL_CLASS}>
              Kapasitas (kg/hari)
            </label>
            <input
              id="mitra-capacity"
              required
              inputMode="numeric"
              value={form.capacityKg}
              onChange={(e) => update("capacityKg", e.target.value)}
              placeholder="60"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="mitra-base" className={LABEL_CLASS}>
              Harga dasar (Rp/kg)
            </label>
            <input
              id="mitra-base"
              required
              inputMode="numeric"
              value={form.basePrice}
              onChange={(e) => update("basePrice", e.target.value)}
              placeholder="30000"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <PartnerComparisonFields
          yesterdayPrice={form.yesterdayPrice}
          tengkulakPrice={form.tengkulakPrice}
          onYesterdayChange={(value) => update("yesterdayPrice", value)}
          onTengkulakChange={(value) => update("tengkulakPrice", value)}
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-gradient-to-r from-ocean-600 to-lagoon-teal px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:opacity-60"
        >
          {submitting ? "Menyimpan & mengirim link..." : "Tambah mitra & kirim link undangan"}
        </button>
      </form>
    </section>
  );
}
