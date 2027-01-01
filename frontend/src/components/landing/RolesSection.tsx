import { LayoutDashboard, Smartphone } from "lucide-react";
import { MITRA_MENUS, PELELANG_MENUS, SEED_PARTNER_GROUPS } from "./landingData";

export function RolesSection() {
  return (
    <section id="peran" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-10 text-center">
          <span className="inline-block rounded-full border border-ocean-200/30 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-ocean-100">
            Dua Tampilan Sesuai Peran
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Papan Desktop Pelelang &amp; Portal Mobile Mitra
          </h2>
          <p className="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-ocean-100/90">
            Akses dipisah dengan autentikasi berbasis role di server agar mitra tidak dapat
            menjalankan aksi pelelang.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div data-anim="role-left" className="avisa-glass-card rounded-3xl p-6 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ocean-bright px-3 py-1 text-[11px] font-extrabold uppercase text-white">
                <LayoutDashboard className="h-3.5 w-3.5" />
                Desktop Board
              </span>
              <span className="font-mono text-xs text-ocean-200">/tpi/dashboard</span>
            </div>
            <h3 className="mt-4 text-xl font-extrabold tracking-[-0.02em] text-white">
              Pelelang / Koperasi TPI
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
              Sembilan modul operasional, komersial, dan sistem untuk mengawal seluruh siklus
              tangkapan harian dari dermaga hingga laporan tutup hari.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PELELANG_MENUS.map((menu) => (
                <div
                  key={menu}
                  className="rounded-xl border border-ocean-200/20 bg-ocean-900/55 px-3 py-2 text-xs font-semibold text-ocean-50"
                >
                  {menu}
                </div>
              ))}
            </div>
          </div>

          <div data-anim="role-right" className="avisa-glass-card rounded-3xl p-6 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-lagoon-teal px-3 py-1 text-[11px] font-extrabold uppercase text-white">
                <Smartphone className="h-3.5 w-3.5" />
                Portal Responsif
              </span>
              <span className="font-mono text-xs text-ocean-200">/mitra/dashboard</span>
            </div>
            <h3 className="mt-4 text-xl font-extrabold tracking-[-0.02em] text-white">
              Mitra Pembeli (Resto · Pasar · Pengolah)
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
              Lima modul mandiri untuk menanggapi penawaran, mengatur kebutuhan harian, memantau
              tagihan, dan mengelola tautan kanal pesan.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {MITRA_MENUS.map((menu) => (
                <span
                  key={menu}
                  className="rounded-xl border border-teal-bright/25 bg-ocean-900/60 px-3 py-1.5 text-xs font-semibold text-ocean-50"
                >
                  {menu}
                </span>
              ))}
            </div>
            <div className="mt-4 space-y-2">
              {SEED_PARTNER_GROUPS.map((group) => (
                <div
                  key={group.label}
                  className="rounded-xl border border-ocean-200/20 bg-ocean-900/55 px-3.5 py-2.5"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide text-teal-bright">
                    {group.label}
                  </p>
                  <p className="mt-0.5 text-xs text-ocean-50/90">{group.items}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
