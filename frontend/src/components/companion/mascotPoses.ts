export const MASCOT_POSES = [
  "basic",
  "greeting",
  "informing",
  "listening",
  "loading",
  "done",
  "celebrate",
  "batasan",
  "warning",
  "fallback",
  "problem",
  "error",
  "sulking-late",
  "bug",
] as const;

export type MascotPose = (typeof MASCOT_POSES)[number];
export type GuideUserRole = "public" | "pelelang" | "mitra";

export function normalizeMascotPose(raw: string | undefined): MascotPose {
  return raw && (MASCOT_POSES as readonly string[]).includes(raw)
    ? (raw as MascotPose)
    : "informing";
}

export const POSE_META: Record<MascotPose, { mood: string; alt: string }> = {
  basic: { mood: "Siap Bantu", alt: "Maskot Avisa pose santai" },
  greeting: { mood: "Menyapa", alt: "Maskot Avisa menyapa pengguna" },
  informing: { mood: "Menjelaskan", alt: "Maskot Avisa menjelaskan fitur" },
  listening: { mood: "Mendengarkan", alt: "Maskot Avisa mendengarkan pertanyaan" },
  loading: { mood: "Berpikir...", alt: "Maskot Avisa sedang menyiapkan jawaban" },
  done: { mood: "Beres!", alt: "Maskot Avisa selesai menjelaskan" },
  celebrate: { mood: "Asyik!", alt: "Maskot Avisa antusias" },
  batasan: { mood: "Batas Scope", alt: "Maskot Avisa menjelaskan batasan scope" },
  warning: { mood: "Guardrail", alt: "Maskot Avisa mengingatkan aturan pengaman" },
  fallback: { mood: "Mode Cadangan", alt: "Maskot Avisa mode cadangan deterministik" },
  problem: { mood: "Hmm...", alt: "Maskot Avisa bingung mencari jawaban" },
  error: { mood: "Kendala", alt: "Maskot Avisa menampilkan pesan kendala" },
  "sulking-late": { mood: "Awas Telat", alt: "Maskot Avisa mengingatkan tenggat waktu" },
  bug: { mood: "Tips Teknis", alt: "Maskot Avisa membantu troubleshooting teknis" },
};

export const IDLE_ROTATION: readonly MascotPose[] = [
  "greeting",
  "basic",
  "celebrate",
  "informing",
  "sulking-late",
];

export function getContextTeaser(pathname: string, role: GuideUserRole): string {
  if (pathname === "/") return "Kenalan sama Avisa?";
  if (pathname === "/produk") return "Mau bedah 4 pilar?";
  if (pathname === "/faq") return "Ada yang belum terjawab?";
  if (pathname === "/login") return "Butuh panduan masuk?";
  if (pathname.startsWith("/tpi/intake")) return "Tips rekam suara?";
  if (pathname.startsWith("/tpi/stock")) return "Bingung kelola stok?";
  if (pathname.startsWith("/tpi/allocations")) return "Apa itu Approval Gate?";
  if (pathname.startsWith("/tpi/offers")) return "Cek alur tenggat?";
  if (pathname.startsWith("/tpi/deals")) return "Cara catat timbang?";
  if (pathname.startsWith("/tpi/reports")) return "Info ekspor Excel?";
  if (pathname.startsWith("/mitra/offers")) return "Cara nego tawaran?";
  if (pathname.startsWith("/mitra/demands")) return "Atur harga maksimum?";
  if (pathname.startsWith("/mitra/settings")) return "Format nomor WA?";
  if (role === "mitra") return "Tanya Portal Mitra?";
  return "Tanya Avisa yuk!";
}

export function getQuickChips(pathname: string, role: GuideUserRole): string[] {
  if (pathname === "/" || pathname === "/produk" || pathname === "/faq" || role === "public") {
    return [
      "Apa itu Avisa & 4 pilarnya?",
      "Apa saja yang di luar scope?",
      "Bagaimana cara kerja Approval Gate?",
      "Bagaimana kalau AI mati?",
    ];
  }
  if (role === "mitra") {
    return [
      "Cara terima atau nego penawaran?",
      "Di mana atur Kebutuhan Harian?",
      "Format nomor WhatsApp yang benar?",
      "Apa saja yang di luar scope?",
    ];
  }
  if (pathname.startsWith("/tpi/allocations")) {
    return [
      "Apa itu Approval Gate?",
      "Bagaimana kalau AI mati?",
      "Cara menandai alokasi selesai?",
      "Apa yang terjadi jika mitra diam?",
    ];
  }
  if (pathname.startsWith("/tpi/intake")) {
    return [
      "Mic saya tidak mau rekam",
      "Bagaimana cara kerja Catat Tangkapan?",
      "Bagaimana kalau AI mati?",
    ];
  }
  return [
    "Alur kerja TPI dari awal sampai laporan?",
    "Apa itu Approval Gate?",
    "Apa yang terjadi jika mitra diam?",
    "Apa saja yang di luar scope?",
  ];
}
