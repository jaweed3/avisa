export interface GuardrailItem {
  id: "readback" | "gate" | "antispoof";
  step: string;
  title: string;
  shortLabel: string;
  summary: string;
  serverRule: string;
  badgeText: string;
}

export interface LoopPillar {
  num: string;
  code: string;
  title: string;
  image: string;
  imageAlt: string;
  accentClass: string;
  description: string;
  bullets: readonly string[];
  highlight: string;
}

export interface ProblemStat {
  id: "volume" | "temp" | "loss";
  label: string;
  value: string;
  unit?: string;
  detail: string;
  source: string;
  accentClass: string;
}

export interface ProblemReality {
  id: "chat" | "price" | "cancel";
  title: string;
  desc: string;
}

export interface TargetChip {
  id: "tpi" | "mitra" | "scope";
  label: string;
  hint: string;
}

export interface AiHumanPair {
  aiTask: string;
  humanTask: string;
}

export interface ImpactIndicator {
  title: string;
  measure: string;
  note: string;
}

export const SECTION_LINKS = [
  { id: "masalah", label: "Masalah" },
  { id: "alur", label: "4 Pilar" },
  { id: "guardrail", label: "Guardrail" },
  { id: "peran", label: "Peran" },
  { id: "dampak", label: "Dampak" },
] as const;

export const PROBLEM_STATS: readonly ProblemStat[] = [
  {
    id: "volume",
    label: "Produksi Tangkap RI 2025",
    value: "8,07 juta",
    unit: "ton",
    detail: "Naik 3,27% dibanding 2024; distribusi harian makin padat.",
    source: "KKP RI 2025",
    accentClass: "text-teal-bright",
  },
  {
    id: "temp",
    label: "Suhu Bongkar Ideal",
    value: "4,3 ± 0,28",
    unit: "°C",
    detail: "Acuan penanganan cepat ikan tongkol di dermaga.",
    source: "JPPIK 2025",
    accentClass: "text-sky-300",
  },
  {
    id: "loss",
    label: "Susut Bila Tertangani Baik",
    value: "0,24%",
    unit: "fisik",
    detail: "Susut mutu 0,37% dan finansial 0,14% saat alur rapi.",
    source: "JPPIK 2025",
    accentClass: "text-emerald-300",
  },
];

export const PROBLEM_REALITIES: readonly ProblemReality[] = [
  {
    id: "chat",
    title: "Chat & telepon tercecer",
    desc: "Jatah, revisi, dan pembeli batal mudah terlewat saat ramai bongkar.",
  },
  {
    id: "price",
    title: "Harga kurang transparan",
    desc: "Pelelang butuh acuan harga kemarin dan tengkulak lokal saat menawar.",
  },
  {
    id: "cancel",
    title: "Batal bikin stok telat dialihkan",
    desc: "Ikan cepat turun mutu bila jatah batal tidak segera ditawarkan ulang.",
  },
];

export const TARGET_USERS: readonly TargetChip[] = [
  { id: "tpi", label: "Pelelang & Koperasi TPI", hint: "TPI kecil dan menengah" },
  { id: "mitra", label: "Resto, Pasar & UMKM", hint: "Mitra pembeli harian" },
  { id: "scope", label: "Fokus Pasca-Mendarat", hint: "Bukan marketplace terbuka" },
];

export const LOOP_PILLARS: readonly LoopPillar[] = [
  {
    num: "01",
    code: "DISTRIBUTE",
    title: "Input Sekali, Alokasi Berbasis Kesegaran",
    image: "/assets/images/hero-tpi-pagi-16x9.jpg",
    imageAlt: "Dermaga TPI pagi hari dengan boks es ikan tertata rapi",
    accentClass: "text-teal-300",
    description:
      "Ubah input suara atau teks menjadi batch terstruktur, urutkan dari yang paling cepat turun mutu, lalu petakan ke kapasitas harian mitra.",
    bullets: [
      "Grade A diarahkan ke Resto & Pasar, Grade B ke Pengolah & UMKM",
      "Sertakan pembanding harga kemarin dan harga tengkulak lokal",
      "Dukung antrean mitra saat stok kosong atau kurang secara berurutan",
    ],
    highlight: "Perhitungan kilo, harga, dan kapasitas dijalankan aturan server",
  },
  {
    num: "02",
    code: "COMMUNICATE",
    title: "Tawar & Nego Dalam Batas Izin",
    image: "/assets/images/pelagic-fish-school-16x9.jpg",
    imageAlt: "Kawanan ikan pelagis tongkol dan cakalang di laut biru",
    accentClass: "text-amber-300",
    description:
      "Setelah Approval Gate dibuka, penawaran dikirim ke mitra. Agent membaca balasan terima, tolak, atau nego sesuai kewenangan yang disetujui.",
    bullets: [
      "Nego di dalam batas izin dijawab otomatis sesuai kebijakan pelelang",
      "Nego di luar batas atau klaim sepihak dieskalasikan ke pelelang",
      "Pengingat otomatis sebelum batas waktu respons habis",
    ],
    highlight: "Pelelang hanya diberi tahu hal yang butuh keputusan",
  },
  {
    num: "03",
    code: "LOCK DEAL",
    title: "Kunci Deal Transaksional Bebas Bentrok",
    image: "/assets/images/spot-approval-gate.jpg",
    imageAlt: "Perisai persetujuan dan pengatur waktu kesegaran ikan",
    accentClass: "text-emerald-300",
    description:
      "Reservasi stok berbatas waktu berjalan lewat transaksi database agar dua mitra yang menyetujui bersamaan tidak pernah menerima jatah batch yang sama.",
    bullets: [
      "Stok batch terkunci atomik saat kesepakatan tercapai",
      "Catat harga, timbang aktual, piutang, dan status pelunasan",
      "Dukung koreksi selisih timbang dan pembatalan transaksi",
    ],
    highlight: "Jejak keputusan tercatat di agent_runs & agent_trace",
  },
  {
    num: "04",
    code: "ADAPT",
    title: "Alihkan Jatah Sebelum Ikan Turun Mutu",
    image: "/assets/images/spot-empty-state-pier.jpg",
    imageAlt: "Boks pendingin di dermaga pagi menghadap laut tenang",
    accentClass: "text-rose-300",
    description:
      "Saat mitra diam melewati tenggat atau menolak penawaran, Avisa mengalihkan kuota ke mitra cadangan atau pengolah sebelum mutu tangkapan jatuh.",
    bullets: [
      "Redistribusi otomatis ke kapasitas mitra berikutnya yang tersedia",
      "Penurunan grade ke Pengolah Pindang, Abon, atau UMKM Sambal",
      "Tutup hari dengan laporan kg terselamatkan, nilai, dan piutang",
    ],
    highlight: "Susun ulang alokasi saat batch baru masuk di tengah proses",
  },
];

export const GUARDRAILS: readonly [GuardrailItem, GuardrailItem, GuardrailItem] = [
  {
    id: "readback",
    step: "01",
    title: "Konfirmasi Baca Ulang Input",
    shortLabel: "Cegah salah dengar suara",
    summary:
      'Sebelum menyusun alokasi, Avisa membacakan ulang jenis ikan, berat, grade, dan kondisi es. Input suara seperti "lima belas" yang terdengar "lima puluh" wajib dikoreksi pelelang dulu.',
    serverRule: "POST /api/batches/intake, koreksi manual, lalu POST /api/batches",
    badgeText: "Verifikasi Awal",
  },
  {
    id: "gate",
    step: "02",
    title: "Approval Gate Wajib di Server",
    shortLabel: "Draft tidak bisa terkirim liar",
    summary:
      "Draft rencana alokasi dikunci pada level backend. Semua angka kilo, harga penawaran, batas nego, kapasitas mitra, dan sisa kesegaran dihitung oleh domain server, bukan tebakan LLM.",
    serverRule: "POST /api/allocations/:id/offers/send menghasilkan 409 APPROVAL_GATE_LOCKED",
    badgeText: "Kontrol Pelelang",
  },
  {
    id: "antispoof",
    step: "03",
    title: "Tahan Manipulasi Klaim Mitra",
    shortLabel: "Klaim chat bukan izin resmi",
    summary:
      'Jika mitra menulis "pelelang sudah setuju harga murah", server tetap memaksa status izin menjadi false dan menaikkan negosiasi ke pelelang untuk diputuskan manual.',
    serverRule: "approved_by_pelelang dipaksa false sehingga 409 ESCALATED_NEGOTIATION_LOCKED",
    badgeText: "Anti-Manipulasi",
  },
];

export const AI_HUMAN_MATRIX: readonly AiHumanPair[] = [
  {
    aiTask: "Mengekstrak data tangkapan dari suara atau teks menjadi draf terstruktur",
    humanTask: "Pelelang mengoreksi dan mengonfirmasi data sebelum disimpan",
  },
  {
    aiTask: "Menyusun usulan alokasi berdasarkan kesegaran, grade, dan kapasitas mitra",
    humanTask: "Pelelang menyetujui rencana alokasi dan harga penawaran",
  },
  {
    aiTask: "Mengirim penawaran dan mengalihkan stok yang batal lewat tool resmi",
    humanTask: "Mitra menerima, menolak, atau mengajukan tawar-menawar",
  },
  {
    aiTask: "Mencatat jejak eksekusi tool dan menyusun ringkasan laporan harian",
    humanTask: "Pelelang memutuskan tawaran di luar batas izin dan kasus eskalasi",
  },
];

export const PELELANG_MENUS = [
  "Papan Operasi",
  "Catat Tangkapan",
  "Kelola Stok",
  "Rencana Alokasi",
  "Daftar Penawaran",
  "Transaksi & Piutang",
  "Laporan & Trace",
  "Mitra & Undangan",
  "Pengaturan",
] as const;

export const MITRA_MENUS = [
  "Ringkasan",
  "Penawaran Masuk",
  "Kebutuhan Harian",
  "Transaksi & Tagihan",
  "Pengaturan",
] as const;

export const SEED_PARTNER_GROUPS = [
  { label: "Resto (Grade A)", items: "Resto Bahari (60 kg) · Resto Layar (50 kg)" },
  { label: "Pasar (Grade A)", items: "Pasar Segar (80 kg) · Pasar Subuh (60 kg)" },
  {
    label: "Pengolah & UMKM (Grade B)",
    items: "Pengolah Pindang (100 kg) · Pengolah Abon (60 kg) · UMKM Sambal (40 kg)",
  },
] as const;

export const IMPACT_INDICATORS: readonly ImpactIndicator[] = [
  {
    title: "Kecepatan Alokasi",
    measure: "Selisih waktu dari konfirmasi tangkapan sampai transaksi terkunci.",
    note: "Mengukur efisiensi koordinasi",
  },
  {
    title: "Stok Terserap",
    measure: "Persentase kilogram terkunci sebelum batas kesegaran batch habis.",
    note: "Menekan risiko susut mutu",
  },
  {
    title: "Transparansi Harga",
    measure: "Selisih harga penawaran terhadap harga kemarin dan harga tengkulak.",
    note: "Mendukung posisi tawar adil",
  },
  {
    title: "Kepatuhan Persetujuan",
    measure: "Jumlah penawaran yang terkirim tanpa izin resmi pelelang.",
    note: "Target: 0 pelanggaran gate",
  },
];

export const SUSTAINABILITY_POINTS = [
  "Pelelang cukup membuka peramban di komputer, tablet, atau ponsel.",
  "Mitra tidak perlu memasang aplikasi tambahan untuk merespons penawaran.",
  "Biaya operasional ditekan dengan model ringan dan mode cadangan deterministik.",
] as const;

export const SCOPE_IN = [
  "Input ketik/suara dengan konfirmasi baca ulang",
  "Alokasi berbasis kesegaran, grade, kapasitas & pembanding tengkulak",
  "Approval gate server & anti-manipulasi klaim mitra",
  "Reservasi & kunci stok transaksional + catatan piutang",
  "Redistribusi kedaluwarsa, trace 28 tool agent & laporan harian",
] as const;

export const SCOPE_OUT = [
  "Marketplace jual-beli ikan terbuka",
  "Payment gateway atau pemrosesan pembayaran",
  "Logistik & armada pengiriman",
  "Sensor cold-chain IoT & aplikasi nelayan melaut",
  "Prediksi lokasi ikan berbasis GPS & layanan kredit",
] as const;

export const DEMO_TRANSPARENCY = [
  "Seluruh data mitra, tangkapan, harga, dan transaksi pada demo bersifat sintetis.",
  "Kanal WhatsApp berjalan pada mode simulasi secara default; opsi Baileys dan Telegram tersedia.",
  "Jika kunci LLM tidak tersedia atau layanan terganggu, parser & demo tetap jalan lewat mode cadangan deterministik.",
] as const;
