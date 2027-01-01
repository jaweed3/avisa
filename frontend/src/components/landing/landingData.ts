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

export interface SimOffer {
  id: string;
  partnerId: string;
  partner: string;
  kindLabel: string;
  grade: "A" | "B";
  species: string;
  kg: number;
  capacityKg: number;
  pricePerKg: number;
  tengkulakPricePerKg: number;
  status: "gate" | "offered" | "escalated" | "expired" | "adapted" | "locked";
  note?: string;
}

export const SECTION_LINKS = [
  { id: "guardrail", label: "Guardrail" },
  { id: "alur", label: "4 Pilar" },
  { id: "simulator", label: "Simulasi" },
  { id: "peran", label: "Peran" },
  { id: "cakupan", label: "Cakupan" },
] as const;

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

export const LOOP_PILLARS: readonly LoopPillar[] = [
  {
    num: "01",
    code: "DISTRIBUTE",
    title: "Input Sekali, Alokasi Berbasis Kesegaran",
    image: "/assets/images/hero-tpi-pagi-16x9.jpg",
    imageAlt: "Dermaga TPI pagi hari dengan boks es ikan tertata rapi",
    accentClass: "text-teal-300",
    description:
      "Pecah input suara atau teks menjadi batch terstruktur, urutkan prioritas dari yang paling cepat turun mutu, lalu petakan ke kapasitas mitra yang sesuai.",
    bullets: [
      "Grade A diarahkan ke Resto & Pasar, Grade B ke Pengolah & UMKM",
      "Sertakan pembanding harga kemarin dan harga tengkulak lokal",
      "Hormati batch yang sudah terikat langganan atau utang",
    ],
    highlight: "Domain backend menghitung kilo, harga & kapasitas",
  },
  {
    num: "02",
    code: "COMMUNICATE",
    title: "Tawar & Nego Dalam Batas Izin",
    image: "/assets/images/pelagic-fish-school-16x9.jpg",
    imageAlt: "Kawanan ikan pelagis tongkol dan cakalang di laut biru",
    accentClass: "text-amber-300",
    description:
      "Begitu Approval Gate dibuka, penawaran dikirim serentak ke mitra. Agent memahami balasan terima, tolak, atau nego harga maupun jumlah kilo.",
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
      "Reservasi stok berbatas waktu dilakukan lewat transaksi database agar dua mitra yang menyetujui bersamaan tidak pernah mendapat jatah batch yang sama.",
    bullets: [
      "Stok batch terkunci atomik saat deal disepakati",
      "Catat harga, berat final, status bayar, dan piutang per mitra",
      "Dukung koreksi selisih timbang dan pembatalan deal",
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
      "Redistribusi otomatis ke kapasitas mitra berikutnya yang masih kosong",
      "Penurunan grade ke Pengolah Pindang, Abon, atau UMKM Sambal",
      "Tutup hari dengan laporan kg terselamatkan, nilai, dan piutang",
    ],
    highlight: "Susun ulang alokasi saat batch baru datang di tengah proses",
  },
];

// Data seed asli dari backend/src/db/seed.ts untuk skenario tunggal 120 kg Tongkol A + 45 kg Cakalang B
export const INITIAL_SIM_OFFERS: readonly SimOffer[] = [
  {
    id: "sim-bahari",
    partnerId: "partner-resto-bahari",
    partner: "Resto Bahari",
    kindLabel: "Resto · Grade A",
    grade: "A",
    species: "Tongkol",
    kg: 60,
    capacityKg: 60,
    pricePerKg: 32000,
    tengkulakPricePerKg: 26000,
    status: "gate",
  },
  {
    id: "sim-layar",
    partnerId: "partner-resto-layar",
    partner: "Resto Layar",
    kindLabel: "Resto · Grade A",
    grade: "A",
    species: "Tongkol",
    kg: 50,
    capacityKg: 50,
    pricePerKg: 30000,
    tengkulakPricePerKg: 26000,
    status: "gate",
  },
  {
    id: "sim-segar",
    partnerId: "partner-pasar-segar",
    partner: "Pasar Segar",
    kindLabel: "Pasar · Grade A",
    grade: "A",
    species: "Tongkol",
    kg: 10,
    capacityKg: 80,
    pricePerKg: 29000,
    tengkulakPricePerKg: 25500,
    status: "gate",
  },
  {
    id: "sim-pindang",
    partnerId: "partner-pengolah-pindang",
    partner: "Pengolah Pindang",
    kindLabel: "Pengolah · Grade B",
    grade: "B",
    species: "Cakalang",
    kg: 45,
    capacityKg: 100,
    pricePerKg: 12000,
    tengkulakPricePerKg: 9000,
    status: "gate",
  },
];

export const PELELANG_MENUS = [
  "Papan Operasi",
  "Catat Tangkapan",
  "Rencana Alokasi",
  "Daftar Penawaran",
  "Transaksi & Piutang",
  "Laporan & Trace",
] as const;

export const SEED_PARTNER_GROUPS = [
  { label: "Resto (Grade A)", items: "Resto Bahari (60 kg) · Resto Layar (50 kg)" },
  { label: "Pasar (Grade A)", items: "Pasar Segar (80 kg) · Pasar Subuh (60 kg)" },
  {
    label: "Pengolah & UMKM (Grade B)",
    items: "Pengolah Pindang (100 kg) · Pengolah Abon (60 kg) · UMKM Sambal (40 kg)",
  },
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
  "Seluruh data mitra, harga, dan batch pada demo bersifat sintetis.",
  "Kanal WhatsApp berjalan pada mode simulasi secara default (opsi Baileys tersedia).",
  "Jika LLM_API_KEY kosong, parser & demo tetap jalan lewat fallback deterministik.",
] as const;
