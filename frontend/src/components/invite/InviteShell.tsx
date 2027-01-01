import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

/** Bingkai halaman undangan mitra: latar laut gelap + kartu putih mobile-first. */
export function InviteShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-ocean-900 px-4 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(46,196,182,0.22),transparent_55%)]" />
      <div className="relative z-10 mb-4 w-full max-w-md">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/25"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Beranda Avisa
        </Link>
      </div>
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_28px_70px_-15px_rgba(2,16,36,0.65)] sm:p-8">
        {children}
      </div>
      <p className="relative z-10 mt-5 text-center text-[11px] text-white/60">
        Avisa — agen alokasi hasil tangkapan untuk TPI, pelelangan, dan mitra.
      </p>
    </div>
  );
}
