import { Clock, RefreshCw, Scale, ShieldCheck } from "lucide-react";
import { PRODUCT_HIGHLIGHTS, type ProductHighlight } from "./landingData";

const HIGHLIGHT_ICONS: Record<ProductHighlight["id"], typeof Clock> = {
  freshness: Clock,
  transparent: Scale,
  server: ShieldCheck,
  fallback: RefreshCw,
};

export function ProductAboutSection() {
  return (
    <section id="tentang" className="relative z-10 pb-10 pt-14 sm:pt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          data-anim="about-card"
          className="avisa-glass-card overflow-hidden rounded-3xl p-6 sm:p-8"
        >
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
                Tentang Avisa
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ocean-100/95 sm:text-base">
                Avisa adalah asisten alokasi tangkapan TPI berbasis web yang membantu pelelang
                mengubah catatan bongkar pagi menjadi penawaran rapi ke mitra pembeli—resto, pasar,
                pengolah, dan UMKM—sebelum kesegaran ikan menurun.
              </p>
              <p className="mt-3 text-xs leading-relaxed text-ocean-100/85 sm:text-sm">
                Bukan marketplace terbuka: Avisa memusatkan alur pada empat tahap terukur, yaitu
                pembagian jatah, komunikasi penawaran, penguncian deal bebas bentrok, dan adaptasi
                otomatis saat mitra menolak atau melewati tenggat. Semua keputusan sensitif tetap
                memerlukan persetujuan manusia.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {PRODUCT_HIGHLIGHTS.map((item) => {
                  const Icon = HIGHLIGHT_ICONS[item.id];
                  return (
                    <div key={item.id} className="flex items-start gap-3">
                      <Icon
                        className="mt-0.5 h-6 w-6 shrink-0 text-teal-bright"
                        strokeWidth={1.8}
                      />
                      <div>
                        <h3 className="text-sm font-extrabold text-white">{item.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-ocean-100/85">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-ocean-200/25 bg-ocean-800 shadow-xl">
                <img
                  src="/assets/images/hero-tpi-pagi-16x9.jpg"
                  alt="Suasana pagi di dermaga TPI dengan boks es ikan tertata rapi"
                  className="h-64 w-full object-cover sm:h-72 lg:h-80"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ocean-900/95 via-ocean-900/60 to-transparent p-5 pt-12">
                  <p className="font-display text-base font-extrabold leading-snug text-white">
                    Dirancang untuk ritme bongkar pagi di TPI.
                  </p>
                  <p className="mt-1 text-xs text-ocean-100/90">
                    Cepat dicatat, transparan ditawar, aman dikunci di server.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
