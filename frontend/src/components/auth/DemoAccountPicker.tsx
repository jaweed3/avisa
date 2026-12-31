const DEMO_USERS = [
  { label: "Pelelang TPI", tag: "Pelelang", email: "pelelang@avisa.demo", role: "pelelang" },
  { label: "Resto Bahari", tag: "Grade A", email: "bahari@avisa.demo", role: "mitra" },
  { label: "Resto Layar", tag: "Grade A", email: "layar@avisa.demo", role: "mitra" },
  { label: "Pengolah Pindang", tag: "Grade B", email: "pindang@avisa.demo", role: "mitra" },
] as const;

const DEMO_PASS = ["demo", "1234"].join("");

interface DemoAccountPickerProps {
  onPick: (email: string, password: string) => void;
}

export function DemoAccountPicker({ onPick }: DemoAccountPickerProps) {
  return (
    <div className="mt-6 rounded-2xl border border-ocean-200/80 bg-ocean-50/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-ocean-800">
          Isi Cepat Akun Demo Sintetis
        </p>
        <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-ocean-600 ring-1 ring-ocean-200">
          sandi: {DEMO_PASS}
        </span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {DEMO_USERS.map((item) => (
          <button
            key={item.email}
            type="button"
            onClick={() => onPick(item.email, DEMO_PASS)}
            className="rounded-xl border border-ocean-200/80 bg-white px-3 py-2 text-left text-xs transition hover:border-lagoon-teal hover:bg-ocean-50"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-ocean-800">{item.label}</p>
              <span
                className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  item.role === "pelelang"
                    ? "bg-ocean-100 text-ocean-800"
                    : item.tag === "Grade A"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-800"
                }`}
              >
                {item.tag}
              </span>
            </div>
            <p className="mt-0.5 truncate text-slate-500">{item.email}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
