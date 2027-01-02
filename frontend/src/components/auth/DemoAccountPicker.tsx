import { ArrowRight } from "lucide-react";

const DEMO_USERS = [
  { label: "Pelelang TPI", tag: "Pelelang", email: "pelelang@avisa.demo", role: "pelelang" },
  { label: "Resto Bahari", tag: "Grade A", email: "bahari@avisa.demo", role: "mitra" },
  { label: "Resto Layar", tag: "Grade A", email: "layar@avisa.demo", role: "mitra" },
  { label: "Pengolah Pindang", tag: "Grade B", email: "pindang@avisa.demo", role: "mitra" },
] as const;

interface DemoAccountPickerProps {
  disabled?: boolean;
  onSelectEmail: (email: string) => void;
}

export function DemoAccountPicker({ disabled = false, onSelectEmail }: DemoAccountPickerProps) {
  return (
    <div className="mt-5 rounded-2xl border border-ocean-200/80 bg-ocean-50/75 p-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-ocean-800">
        Pilih Akun (Mode Dev)
      </p>
      <p className="mt-1 text-[11px] text-slate-500">
        Klik salah satu akun di bawah untuk mengisi email, lalu masukkan kata sandi.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {DEMO_USERS.map((item) => (
          <button
            key={item.email}
            type="button"
            disabled={disabled}
            onClick={() => onSelectEmail(item.email)}
            className="group rounded-xl border border-ocean-200/80 bg-white px-3 py-2.5 text-left text-xs transition hover:border-lagoon-teal hover:bg-ocean-50 disabled:opacity-60"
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
            <div className="mt-1 flex items-center justify-between gap-2">
              <p className="truncate text-slate-500">{item.email}</p>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ocean-300 transition group-hover:translate-x-0.5 group-hover:text-lagoon-teal" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
