import {
  ArrowRight,
  LogOut,
  MessageCircle,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { extractApiError } from "../lib/api";
import { formatKg, formatRupiah } from "../lib/format";
import { useAuthStore } from "../stores/auth.store";
import { useBoardStore } from "../stores/board.store";

export function PartnerSettingsPage() {
  const { user, signOut } = useAuthStore();
  const { partnerProfile, error, loadPartnerProfile, updatePartnerPhone, clearError } =
    useBoardStore();
  const navigate = useNavigate();

  const [phoneInput, setPhoneInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    void loadPartnerProfile();
  }, [loadPartnerProfile]);

  useEffect(() => {
    setPhoneInput(partnerProfile?.phone ?? "");
  }, [partnerProfile?.phone]);

  const handleSavePhone = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    if (trimmed && !/^62\d{8,15}$/.test(trimmed)) {
      setNotice({
        tone: "error",
        message: "Format nomor harus diawali 62 tanpa tanda + atau spasi (contoh: 6281234567890).",
      });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const msg = await updatePartnerPhone(trimmed ? trimmed : null);
      setNotice({ tone: "success", message: msg });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleClearPhone = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const msg = await updatePartnerPhone(null);
      setPhoneInput("");
      setNotice({ tone: "success", message: msg });
    } catch (err) {
      setNotice({ tone: "error", message: extractApiError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    void navigate("/", { replace: true });
  };

  return (
    <div>
      <PageHeader
        title="Pengaturan Mitra"
        description="Kelola profil akun, informasi mitra usaha, dan nomor WhatsApp untuk menerima notifikasi penawaran otomatis."
      />

      {error && <AlertBanner tone="error" message={error} onClose={clearError} />}
      {notice && (
        <AlertBanner tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Notifikasi WhatsApp */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
                <MessageCircle className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-ocean-900">
                  Notifikasi WhatsApp
                </h2>
                <p className="text-xs text-slate-500">
                  Digunakan untuk kirim penawaran &amp; kenali balasan{" "}
                  <span className="font-mono font-semibold text-slate-700">YA / TOLAK / NEGO</span>.
                </p>
              </div>
            </div>
            <StatusBadge
              value={partnerProfile?.phone ? "approved" : "pending"}
              label={partnerProfile?.phone ? "Terhubung" : "Belum Diatur"}
            />
          </div>

          <form onSubmit={(e) => void handleSavePhone(e)} className="mt-5 space-y-3">
            <div>
              <label htmlFor="wa-phone" className="block text-xs font-semibold text-slate-700">
                Nomor WhatsApp (format 628...)
              </label>
              <input
                id="wa-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="6281234567890"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-100"
              />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Tanpa tanda +, spasi, atau tanda hubung. Setiap nomor hanya dapat terhubung ke satu
                akun mitra.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-ocean-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-ocean-700 disabled:opacity-60"
              >
                {saving ? "Menyimpan..." : "Simpan Nomor"}
              </button>
              {partnerProfile?.phone && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClearPhone()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Nomor
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Profil Akun */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
              <User className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ocean-900">Profil Akun</h2>
              <p className="text-xs text-slate-500">Data sesi aktif dari autentikasi Avisa.</p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Nama Akun</dt>
              <dd className="font-semibold text-slate-900">{user?.name ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-mono text-xs text-slate-800">{user?.email ?? "—"}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <dt className="text-slate-500">Peran</dt>
              <dd className="capitalize">
                <StatusBadge value="locked" label={user?.role ?? "mitra"} />
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">ID Mitra</dt>
              <dd className="font-mono text-xs text-slate-700">{user?.partnerId ?? "—"}</dd>
            </div>
          </dl>
        </section>

        {/* Identitas Mitra & Acuan Harga */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ocean-50 text-ocean-700">
                <Store className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-ocean-900">
                  Identitas Usaha &amp; Acuan Harga
                </h2>
                <p className="text-xs text-slate-500">
                  Dikelola oleh admin TPI; hubungi pelelang jika perlu ubah kapasitas atau grade.
                </p>
              </div>
            </div>
            <Link
              to="/mitra/demands"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-ocean-200 bg-ocean-50 px-2.5 py-1.5 text-xs font-semibold text-ocean-800 transition hover:bg-ocean-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Kebutuhan Harian
            </Link>
          </div>

          {partnerProfile ? (
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Nama Usaha
                </dt>
                <dd className="mt-1 font-semibold text-slate-900">{partnerProfile.name}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Jenis / Grade
                </dt>
                <dd className="mt-1 font-semibold capitalize text-slate-900">
                  {partnerProfile.kind} · Grade {partnerProfile.grades.join(", ")}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Kapasitas Harian
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-slate-900">
                  {formatKg(partnerProfile.capacity_kg)}
                </dd>
              </div>
              <div className="rounded-xl bg-ocean-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-ocean-700">
                  Harga Dasar
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-ocean-900">
                  {formatRupiah(partnerProfile.base_price)}/kg
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Harga Kemarin
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-slate-900">
                  {formatRupiah(partnerProfile.yesterday_price)}/kg
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Pembanding Tengkulak
                </dt>
                <dd className="mt-1 font-semibold tabular-nums text-slate-900">
                  {formatRupiah(partnerProfile.tengkulak_price)}/kg
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 text-xs text-slate-500">Memuat informasi mitra...</p>
          )}
        </section>

        {/* Keamanan & Sesi */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-ocean-900">
                Keamanan &amp; Sesi
              </h2>
              <p className="text-xs text-slate-500">
                Akses data mitra dibatasi otomatis di server berdasarkan akun yang login.
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2 text-xs text-slate-600">
            <li>• Penawaran, kebutuhan, dan transaksi terkunci hanya ke ID mitra Anda.</li>
            <li>• Registrasi publik dinonaktifkan; perubahan kata sandi melalui admin TPI.</li>
            <li>• Persetujuan negosiasi di luar batas tetap melalui pelelang di approval gate.</li>
          </ul>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
          >
            <LogOut className="h-4 w-4" />
            Keluar dari Akun
          </button>
        </section>

        {/* Kebutuhan & Alokasi Harian (tautan eksplisit agar alur edit jelas) */}
        <section className="rounded-2xl border border-ocean-200/80 bg-ocean-50/50 p-5 shadow-[0_1px_2px_rgba(4,26,54,0.04)] lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-ocean-700 ring-1 ring-ocean-200">
                <SlidersHorizontal className="h-4.5 w-4.5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-ocean-900">
                  Pengaturan Kebutuhan &amp; Harga Maksimum Harian
                </h2>
                <p className="text-xs text-slate-600">
                  Target kg/hari, pilihan spesies, dan harga maksimum per kg dapat diubah mandiri di
                  menu Kebutuhan Harian. Identitas usaha, grade, dan kapasitas dasar dikelola oleh
                  admin TPI.
                </p>
              </div>
            </div>
            <Link
              to="/mitra/demands"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-ocean-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-ocean-700"
            >
              <span>Kelola Kebutuhan Harian</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
