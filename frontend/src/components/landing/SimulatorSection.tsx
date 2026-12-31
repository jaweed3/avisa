import { ApprovalGateSimulator } from "./ApprovalGateSimulator";

interface SimulatorSectionProps {
  primaryCtaTo: string;
}

export function SimulatorSection({ primaryCtaTo }: SimulatorSectionProps) {
  return (
    <section id="simulator" className="relative z-10 py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div data-anim="section-heading" className="mb-7 text-center">
          <span className="inline-block rounded-full border border-teal-bright/40 bg-ocean-900/75 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-bright">
            Uji Coba Interaktif
          </span>
          <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Coba Sendiri Approval Gate &amp; Anti-Manipulasi
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-ocean-100/90">
            Skenario tunggal memakai data mitra &amp; harga dari{" "}
            <code className="rounded bg-ocean-900/70 px-1.5 py-0.5 text-xs text-teal-bright">
              backend/src/db/seed.ts
            </code>
            . Bandingkan alokasi terukur Avisa dengan harga tengkulak lokal.
          </p>
        </div>

        <div data-anim="sim-box">
          <ApprovalGateSimulator primaryCtaTo={primaryCtaTo} />
        </div>
      </div>
    </section>
  );
}
