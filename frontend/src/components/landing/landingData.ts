export interface GuardrailItem {
  id: "readback" | "gate" | "antispoof";
  step: string;
  title: string;
  shortLabel: string;
  summary: string;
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

export interface AiHumanPair {
  aiTask: string;
  humanTask: string;
}

export interface ImpactIndicator {
  title: string;
  measure: string;
  note: string;
}

export interface PublicNavLink {
  to: "/" | "/produk" | "/faq";
  label: string;
}

export interface ProductAnchorLink {
  id: string;
  label: string;
}

export interface ProductHighlight {
  id: "freshness" | "transparent" | "server" | "fallback";
  title: string;
  desc: string;
}

export interface HowToUseStep {
  step: string;
  title: string;
  desc: string;
  note: string;
}

export type HowToUseRole = "pelelang" | "mitra";

export type FaqCategory = "semua" | "umum" | "keamanan" | "demo";

export interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, "semua">;
  categoryLabel: string;
  question: string;
  answer: string;
}

export const PUBLIC_NAV_LINKS: readonly PublicNavLink[] = [
  { to: "/", label: "Beranda" },
  { to: "/produk", label: "Produk" },
  { to: "/faq", label: "FAQ" },
];

export const PRODUCT_ANCHOR_LINKS: readonly ProductAnchorLink[] = [
  { id: "tentang", label: "Tentang" },
  { id: "alur", label: "Alur Sistem" },
  { id: "guardrail", label: "Guardrail" },
  { id: "fitur", label: "Fitur & Peran" },
  { id: "cara-pakai", label: "Cara Pakai" },
  { id: "dampak", label: "Dampak & Cakupan" },
];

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
    highlight: "Setiap keputusan tercatat rapi dan bisa diperiksa kembali",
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
    badgeText: "Verifikasi Awal",
  },
  {
    id: "gate",
    step: "02",
    title: "Approval Gate Wajib di Server",
    shortLabel: "Draft tidak bisa terkirim liar",
    summary:
      "Draft rencana alokasi dikunci sebelum disetujui. Semua angka kilo, harga penawaran, batas nego, kapasitas mitra, dan sisa kesegaran dihitung oleh aturan pasti sistem, bukan tebakan AI.",
    badgeText: "Kontrol Pelelang",
  },
  {
    id: "antispoof",
    step: "03",
    title: "Tahan Manipulasi Klaim Mitra",
    shortLabel: "Klaim chat bukan izin resmi",
    summary:
      'Jika mitra menulis "pelelang sudah setuju harga murah", sistem tetap menahannya sebagai klaim dan menaikkan negosiasi ke pelelang untuk diputuskan manual.',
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

export const PRODUCT_HIGHLIGHTS: readonly ProductHighlight[] = [
  {
    id: "freshness",
    title: "Berbasis Kesegaran",
    desc: "Prioritas pembagian dihitung dari umur simpan dan kondisi es tiap batch agar tangkapan cepat terserap.",
  },
  {
    id: "transparent",
    title: "Harga Transparan",
    desc: "Usulan penawaran menyertakan pembanding harga kemarin dan tengkulak lokal sebagai pegangan pelelang.",
  },
  {
    id: "server",
    title: "Aturan di Server",
    desc: "Kilo, kapasitas mitra, batas nego, dan kunci stok dikunci transaksi database dan Approval Gate server.",
  },
  {
    id: "fallback",
    title: "Tetap Siap Jalan",
    desc: "Bila layanan AI tidak aktif atau kunci LLM kosong, mode cadangan deterministik tetap melayani alur dasar.",
  },
];

export const HOW_TO_USE_STEPS: Record<HowToUseRole, readonly HowToUseStep[]> = {
  pelelang: [
    {
      step: "01",
      title: "Masuk ke Papan Operasi",
      desc: "Buka halaman masuk lewat peramban desktop atau ponsel, lalu pantau ringkasan kesegaran batch, kapasitas mitra, dan penawaran aktif hari ini.",
      note: "Halaman: Papan Operasi",
    },
    {
      step: "02",
      title: "Catat Tangkapan & Baca Ulang",
      desc: "Ketik atau rekam suara hasil bongkar pagi. Periksa hasil baca ulang jenis ikan, kilo, grade, dan kondisi es sebelum disimpan sebagai stok.",
      note: "Halaman: Catat Tangkapan",
    },
    {
      step: "03",
      title: "Tinjau & Buka Approval Gate",
      desc: "Periksa usulan alokasi per mitra beserta pembanding harga kemarin dan tengkulak. Sesuaikan bila perlu, lalu setujui rencana agar penawaran terkirim.",
      note: "Halaman: Rencana Alokasi",
    },
    {
      step: "04",
      title: "Awasi Penawaran & Eskalasi",
      desc: "Terima, tolak, dan nego dalam batas izin diproses otomatis. Tawaran di luar batas atau klaim sepihak masuk ke pelelang untuk diputuskan manual.",
      note: "Halaman: Daftar Penawaran",
    },
    {
      step: "05",
      title: "Kunci Deal & Tutup Hari",
      desc: "Catat timbang aktual, piutang, dan status pelunasan. Di akhir hari, periksa laporan kg terselamatkan, nilai total, dan jejak keputusan agent.",
      note: "Halaman: Transaksi & Laporan",
    },
  ],
  mitra: [
    {
      step: "01",
      title: "Aktifkan Akun & Tautan Kanal",
      desc: "Buka tautan undangan dari pelelang untuk masuk ke Portal Mitra. Atur tautan kanal WhatsApp atau Telegram di pengaturan bila ingin menerima notifikasi pesan.",
      note: "Halaman: Undangan & Pengaturan",
    },
    {
      step: "02",
      title: "Isi Kebutuhan Harian",
      desc: "Tetapkan jenis ikan, grade, kapasitas harian, dan plafon harga maksimum supaya alokasi yang masuk sesuai kebutuhan operasional Anda.",
      note: "Halaman: Kebutuhan Harian",
    },
    {
      step: "03",
      title: "Cek Penawaran Masuk",
      desc: "Setiap penawaran menampilkan berat, harga, grade, serta sisa batas waktu respons agar Anda bisa memutuskan sebelum mutu tangkapan turun.",
      note: "Halaman: Penawaran Masuk",
    },
    {
      step: "04",
      title: "Terima, Tolak, atau Nego",
      desc: "Pilih langsung lewat Portal Mitra atau balas pesan sesuai format. Bila stok kosong, permintaan Anda masuk antrean hari yang sama secara berurutan.",
      note: "Respons dalam batas waktu",
    },
    {
      step: "05",
      title: "Ambil Ikan & Pantau Tagihan",
      desc: "Setelah kesepakatan terkunci, lihat tiket pengambilan, realisasi timbang aktual, dan status pelunasan di satu tempat.",
      note: "Halaman: Transaksi & Tagihan",
    },
  ],
};

export const FAQ_CATEGORIES: readonly { id: FaqCategory; label: string }[] = [
  { id: "semua", label: "Semua" },
  { id: "umum", label: "Umum" },
  { id: "keamanan", label: "Alur & Keamanan" },
  { id: "demo", label: "Demo & Kanal" },
];

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "what-is-avisa",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apa itu Avisa dan siapa yang memakainya?",
    answer:
      "Avisa adalah AI agent berbasis web untuk membantu pelelang atau koperasi TPI mengalokasikan tangkapan pagi ke mitra pembeli (resto, pasar, pengolah, dan UMKM). Avisa menghubungkan pencatatan batch, penawaran, negosiasi, penguncian deal, hingga adaptasi stok saat terjadi penolakan atau keterlambatan.",
  },
  {
    id: "not-marketplace",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apakah Avisa merupakan marketplace atau memproses pembayaran?",
    answer:
      "Bukan. Cakupan Avisa dikunci pada alokasi, komunikasi penawaran, penguncian stok transaksional, catatan piutang, dan adaptasi stok. Marketplace terbuka, payment gateway, armada logistik, sensor cold-chain IoT, aplikasi nelayan melaut, prediksi lokasi GPS, dan layanan kredit tidak termasuk.",
  },
  {
    id: "install-app",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apakah pelelang atau mitra wajib memasang aplikasi tambahan?",
    answer:
      "Tidak. Pelelang cukup membuka papan operasi lewat peramban di komputer, tablet, atau ponsel. Mitra juga bisa merespons penawaran dari Portal Mitra berbasis web atau lewat kanal pesan yang ditautkan.",
  },
  {
    id: "voice-readback",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana Avisa mencegah salah dengar dari input suara?",
    answer:
      "Setiap input suara atau teks selalu dibacakan ulang terlebih dahulu (jenis ikan, berat, grade, dan kondisi es). Pelelang wajib memeriksa dan mengoreksi jika ada kekeliruan sebelum batch disimpan dan dipakai untuk menyusun rencana alokasi.",
  },
  {
    id: "approval-gate",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Apakah AI bisa mengirim penawaran atau mengubah harga tanpa izin?",
    answer:
      "Tidak. Draft rencana alokasi dikunci oleh Approval Gate di server sampai disetujui pelelang. Semua perhitungan kilo, harga penawaran, batas nego, kapasitas mitra, dan sisa kesegaran dijalankan oleh aturan pasti di server, bukan tebakan AI.",
  },
  {
    id: "anti-spoof",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana bila mitra mengklaim pelelang sudah setuju harga murah di chat?",
    answer:
      "Sistem menahan klaim sepihak tersebut dan tidak menganggapnya izin resmi. Negosiasi di luar batas kewenangan otomatis dinaikkan ke pelelang untuk diputuskan secara manual.",
  },
  {
    id: "race-condition",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Apa yang terjadi jika dua mitra menerima jatah batch yang sama bersamaan?",
    answer:
      "Reservasi dan penguncian stok dijalankan lewat transaksi database berbatas waktu. Dengan cara ini, satu jatah batch tidak pernah diberikan kepada dua mitra sekaligus.",
  },
  {
    id: "partner-timeout",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana jika mitra diam melewati batas waktu atau membatalkan?",
    answer:
      "Kuota otomatis dialihkan ke mitra cadangan yang kapasitasnya tersedia, atau diturunkan grade-nya ke pengolah sebelum mutu ikan turun. Semua perubahan dan alasan tercatat di laporan tutup hari.",
  },
  {
    id: "demo-data",
    category: "demo",
    categoryLabel: "Demo & Kanal",
    question: "Apakah data mitra dan harga di aplikasi sekarang adalah data asli TPI?",
    answer:
      "Belum. Seluruh data mitra, tangkapan, harga pembanding, dan transaksi yang tersedia pada mode demo bersifat sintetis untuk keperluan pengujian alur lengkap.",
  },
  {
    id: "wa-channel",
    category: "demo",
    categoryLabel: "Demo & Kanal",
    question: "Kanal pesan apa saja yang didukung untuk demo dan uji coba?",
    answer:
      "Secara default kanal WhatsApp berjalan pada mode simulasi agar aman diuji tanpa mengirim pesan keluar. Opsi integrasi WhatsApp Baileys dan Telegram juga tersedia sesuai konfigurasi server.",
  },
  {
    id: "llm-down",
    category: "demo",
    categoryLabel: "Demo & Kanal",
    question: "Apa yang terjadi bila layanan AI sedang tidak tersedia?",
    answer:
      "Jika kunci LLM kosong atau layanan terganggu, sistem tetap dapat berjalan memakai mode cadangan deterministik sehingga pencatatan dasar dan alur demo tidak terhenti.",
  },
];
