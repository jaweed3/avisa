export interface FieldProblem {
  id: "slow" | "cancel" | "price";
  title: string;
  impact: string;
}

export interface WorkflowStep {
  num: string;
  id: "record" | "plan" | "send" | "adapt";
  shortTitle: string;
  title: string;
  points: readonly string[];
  chips?: readonly string[];
  comparisonChips?: readonly { label: string; tone: "neutral" | "accent" }[];
}

export interface TrustStat {
  id: "gate" | "exact" | "backup";
  value: string;
  note: string;
}

export interface RoleBenefit {
  id: string;
  title: string;
  benefit: string;
}

export interface RoleTab {
  id: "pelelang" | "mitra";
  label: string;
  items: readonly RoleBenefit[];
}

export interface PositionRow {
  category: string;
  commonApproach: string;
  avisaPosition: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const SECTION_LINKS = [
  { id: "masalah", label: "Masalah" },
  { id: "alur", label: "Alur" },
  { id: "kendali", label: "Kendali" },
  { id: "peran", label: "Peran" },
  { id: "faq", label: "FAQ" },
] as const;

export const FIELD_PROBLEMS: readonly FieldProblem[] = [
  {
    id: "slow",
    title: "Distribusi Lambat",
    impact: "Chat terpisah bikin ikan keburu turun mutu.",
  },
  {
    id: "cancel",
    title: "Pembeli Batal Mendadak",
    impact: "Cari pengganti satu per satu makan waktu.",
  },
  {
    id: "price",
    title: "Harga Tidak Transparan",
    impact: "Tanpa pembanding, posisi tawar nelayan lemah.",
  },
];

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    num: "01",
    id: "record",
    shortTitle: "Catat Suara / Teks",
    title: "Catat Suara atau Teks",
    points: ["Jenis, berat, mutu, dan kondisi es.", "Otomatis rapi, tetap bisa dikoreksi."],
    chips: ["Grade A", "Grade B", "Grade AB"],
  },
  {
    num: "02",
    id: "plan",
    shortTitle: "Rencana & Harga",
    title: "Rencana Alokasi & Harga",
    points: [
      "Urut dari kesegaran dan kapasitas mitra.",
      "Langsung muncul pembanding harga harian.",
    ],
    comparisonChips: [
      { label: "Harga Kemarin", tone: "neutral" },
      { label: "Harga Tengkulak", tone: "accent" },
    ],
  },
  {
    num: "03",
    id: "send",
    shortTitle: "Setujui & Kirim",
    title: "Setujui & Kirim ke Mitra",
    points: [
      "Terkirim hanya setelah pelelang setuju.",
      "Mitra terima, tolak, atau tawar tanpa unduh aplikasi.",
    ],
    chips: ["Terima", "Tawar", "Tolak"],
  },
  {
    num: "04",
    id: "adapt",
    shortTitle: "Pengalihan & Rekap",
    title: "Pengalihan & Rekap Harian",
    points: [
      "Stok batal cepat dialihkan ke mitra lain.",
      "Timbang aktual dan piutang otomatis terekap.",
    ],
    chips: ["Stok Dialihkan", "Rekap Harian"],
  },
];

export const AI_TASKS = [
  "Rapikan catatan suara atau teks",
  "Usulkan alokasi & pembanding harga",
  "Kirim & alihkan penawaran berizin",
  "Rekap laporan harian otomatis",
] as const;

export const AUCTIONEER_TASKS = [
  "Koreksi & konfirmasi stok",
  "Setujui alokasi & harga",
  "Putuskan tawaran di luar batas",
  "Cek timbang aktual & pelunasan",
] as const;

export const TRUST_STATS: readonly TrustStat[] = [
  {
    id: "gate",
    value: "0 Penawaran Tanpa Izin",
    note: "Terkunci sebelum disetujui.",
  },
  {
    id: "exact",
    value: "Hitungan Baku & Pasti",
    note: "Bukan tebakan otomatis.",
  },
  {
    id: "backup",
    value: "Tetap Jalan Saat Gangguan",
    note: "Mode cadangan siap dipakai.",
  },
];

export const ROLE_TABS: readonly RoleTab[] = [
  {
    id: "pelelang",
    label: "Pelelang & Koperasi",
    items: [
      {
        id: "browser",
        title: "Cukup Lewat Browser",
        benefit: "Jalan di HP, tablet, atau laptop.",
      },
      {
        id: "freshness",
        title: "Tekan Susut Mutu",
        benefit: "Stok sisa cepat dialihkan.",
      },
      {
        id: "ledger",
        title: "Piutang & Rekap Rapi",
        benefit: "Timbang dan pelunasan tercatat otomatis.",
      },
    ],
  },
  {
    id: "mitra",
    label: "Mitra Pembeli",
    items: [
      {
        id: "no-install",
        title: "Tanpa Install Aplikasi",
        benefit: "Langsung tanggapi penawaran.",
      },
      {
        id: "capacity",
        title: "Pasokan Pas Kebutuhan",
        benefit: "Sesuai kapasitas dan kelas mutu.",
      },
      {
        id: "transparent",
        title: "Status Selalu Jelas",
        benefit: "Terima, tolak, atau tawar langsung.",
      },
    ],
  },
];

export const POSITION_ROWS: readonly PositionRow[] = [
  {
    category: "Agregator Besar",
    commonApproach: "Butuh hub fisik besar",
    avisaPosition: "TPI kecil tanpa hub fisik",
  },
  {
    category: "Aplikasi Laut / Izin",
    commonApproach: "Fokus di laut & kuota",
    avisaPosition: "Fokus pasca-mendarat",
  },
  {
    category: "Tengkulak Lama",
    commonApproach: "Harga tertutup",
    avisaPosition: "Pembanding harga transparan",
  },
];

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "scope",
    question: "Apakah Avisa marketplace, jasa kirim, atau pembayaran?",
    answer:
      "Bukan. Avisa fokus pada alokasi, penawaran, dan pencatatan harian setelah ikan mendarat di TPI.",
  },
  {
    id: "install",
    question: "Apakah mitra pembeli harus unduh aplikasi?",
    answer:
      "Tidak. Pelelang cukup pakai browser, dan mitra langsung merespons tanpa install aplikasi tambahan.",
  },
  {
    id: "control",
    question: "Bisakah Avisa menjual tanpa izin pelelang?",
    answer: "Tidak bisa. Semua alokasi, harga, dan tawaran di luar batas wajib disetujui pelelang.",
  },
];
