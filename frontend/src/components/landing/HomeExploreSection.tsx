import { ArrowRight, CircleHelp, Layers } from "lucide-react";
import { WaterTransitionLink } from "../ui/WaterTransitionLink";
import { SeabedHorizonEdge } from "./OceanDecor";

interface HomeExploreSectionProps {
  isAuthenticated: boolean;
  primaryCtaTo: string;
  primaryCtaLabel: string;
}

export function HomeExploreSection({
  isAuthenticated,
  primaryCtaTo,
  primaryCtaLabel,
}: HomeExploreSectionProps) {
  return (
    <section className="relative z-10 pb-24 pt-4 sm:pb-28 sm:pt-6">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div data-anim="home-explore" className="avisa-glass-card rounded-3xl p-6 sm:p-8">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-2xl font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-3xl">
                Lanjut Kenali Produk atau Mulai Coba Sekarang
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ocean-100/90 sm:text-sm">
                Supaya halaman beranda tetap ringkas, rincian alur, fitur, cara pakai, dan
                pertanyaan umum sudah dipisah rapi ke halaman masing-masing.
              </p>
              <div className="mt-5">
                <WaterTransitionLink
                  to={primaryCtaTo}
                  className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-teal-bright to-lagoon-teal px-5 py-2.5 text-xs font-extrabold text-ocean-900 shadow-lg transition hover:brightness-110 sm:text-sm"
                >
                  <span>
                    {isAuthenticated ? `Buka ${primaryCtaLabel}` : "Mulai dengan Akun Demo"}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </WaterTransitionLink>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <WaterTransitionLink
                to="/produk"
                enableFlood
                className="group flex flex-col justify-between rounded-2xl border border-ocean-200/25 bg-ocean-900/65 p-5 transition-colors hover:border-teal-bright/60 hover:bg-ocean-800/80"
              >
                <div>
                  <Layers className="h-7 w-7 text-teal-bright" strokeWidth={1.75} />
                  <h3 className="mt-3 text-lg font-extrabold tracking-[-0.015em] text-white">
                    Produk
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ocean-100/90">
                    Tentang Avisa, 4 pilar alur sistem, guardrail server, fitur pelelang &amp;
                    mitra, serta panduan cara pakai langkah demi langkah.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-bright transition-colors group-hover:text-white">
                  <span>Buka halaman Produk</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </WaterTransitionLink>

              <WaterTransitionLink
                to="/faq"
                enableFlood
                className="group flex flex-col justify-between rounded-2xl border border-ocean-200/25 bg-ocean-900/65 p-5 transition-colors hover:border-teal-bright/60 hover:bg-ocean-800/80"
              >
                <div>
                  <CircleHelp className="h-7 w-7 text-sky-300" strokeWidth={1.75} />
                  <h3 className="mt-3 text-lg font-extrabold tracking-[-0.015em] text-white">
                    FAQ
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ocean-100/90">
                    Jawaban cepat seputar keamanan Approval Gate, batasan cakupan, mode demo, info
                    kontak sistem, dan ajakan mulai mencoba aplikasi.
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-sky-300 transition-colors group-hover:text-white">
                  <span>Baca FAQ lengkap</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </WaterTransitionLink>
            </div>
          </div>
        </div>
      </div>

      <SeabedHorizonEdge />
    </section>
  );
}
