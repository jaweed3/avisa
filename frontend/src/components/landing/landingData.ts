import type { HotspotRegionId } from "./indonesiaMapPaths";

export type CitationId = "kkp2025" | "jppik2025" | "brin" | "jpisi2025";

export interface CitationRef {
  id: CitationId;
  label: string;
  fullTitle: string;
  url: string;
}

export interface ArchipelagoHotspot {
  id: HotspotRegionId;
  regionName: string;
  shortLabel: string;
  tag: string;
  metric: string;
  headline: string;
  problemSolved: string;
  citationIds: readonly CitationId[];
  accent: "teal" | "amber" | "sky" | "emerald";
  labelOffset: { dx: number; dy: number; anchor: "start" | "end" };
}

export interface LoopPillar {
  num: string;
  code: string;
  title: string;
  depthLabel: string;
  zoneLabel: string;
  accentClass: string;
  accentHex: string;
  badgeClass: string;
  summary: string;
  chips: readonly string[];
  telemetryTitle: string;
  telemetryDetail: string;
}

export interface ProblemStat {
  id: "volume" | "temp" | "loss";
  label: string;
  value: string;
  unit?: string;
  detail: string;
  citationId: CitationId;
  regionId: HotspotRegionId;
  accentClass: string;
}

export interface ProblemReality {
  id: "chat" | "price" | "cancel";
  title: string;
  desc: string;
  regionId: HotspotRegionId;
  regionLabel: string;
  citationId: CitationId;
}

export type ProductFeatureId = "intake" | "alokasi" | "nego" | "deal" | "adapt";

export interface ProductFeatureItem {
  id: ProductFeatureId;
  num: string;
  title: string;
  shortLabel: string;
  moduleLabel: string;
  summary: string;
  highlights: readonly string[];
  videoWebmSrc: string;
  videoMp4Src: string;
  posterSrc: string;
  accentClass: string;
  badgeClass: string;
}

export interface ReadinessHighlight {
  id: "browser" | "control" | "channel";
  title: string;
  desc: string;
}

export interface PublicNavLink {
  to: "/" | "/produk" | "/faq";
  label: string;
}

export interface ProductAnchorLink {
  id: string;
  label: string;
}

export interface HowToUseStep {
  step: string;
  title: string;
  desc: string;
  note: string;
}

export type HowToUseRole = "pelelang" | "mitra";

export type FaqCategory = "umum" | "keamanan";

export interface FaqItem {
  id: string;
  category: FaqCategory;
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
  { id: "fitur", label: "Fitur Utama" },
  { id: "cara-pakai", label: "Cara Pakai" },
];

export const CITATIONS: Record<CitationId, CitationRef> = {
  kkp2025: {
    id: "kkp2025",
    label: "KKP RI 2025",
    fullTitle:
      "KKP RI — Data Insight Produksi Ikan Tangkap (8,07 juta ton, naik 3,27% dibanding 2024)",
    url: "https://portaldata.kkp.go.id/datainsight/produksi-ikan-tangkap",
  },
  jppik2025: {
    id: "jppik2025",
    label: "JPPIK 2025",
    fullTitle:
      "JPPIK (2025) — Analisis Susut Hasil Tangkapan Ikan Tongkol di Perairan Teluk Semangka, Lampung",
    url: "https://jppik.id/index.php/jppik/article/view/679",
  },
  brin: {
    id: "brin",
    label: "BRIN",
    fullTitle: "BRIN — Penyebab dan Dampak Ekologis dari Susut Hasil Produksi Ikan di Indonesia",
    url: "https://penerbit.brin.go.id/press/catalog/download/908/886/20253?inline=1",
  },
  jpisi2025: {
    id: "jpisi2025",
    label: "JPISI 2025",
    fullTitle:
      "JPISI (2025) — Peran Modal Sosial dalam Tindakan Interaksi Nelayan dengan Tengkulak",
    url: "https://jurnal.line.or.id/index.php/jpisi/article/view/177",
  },
};

export const ARCHIPELAGO_HOTSPOTS: readonly ArchipelagoHotspot[] = [
  {
    id: "lampung",
    regionName: "Teluk Semangka, Lampung",
    shortLabel: "Lampung",
    tag: "Studi Lapangan Tongkol",
    metric: "4,3 ± 0,28 °C · 0,24% susut fisik",
    headline: "Penanganan cepat di dermaga menekan susut mutu 0,37% dan finansial 0,14%",
    problemSolved:
      "Avisa mengurutkan batch dari yang paling cepat turun mutu agar tangkapan segera teralokasi sebelum suhu naik.",
    citationIds: ["jppik2025"],
    accent: "teal",
    labelOffset: { dx: -16, dy: 26, anchor: "end" },
  },
  {
    id: "jateng",
    regionName: "Pantura, Jawa Tengah",
    shortLabel: "Jawa Tengah",
    tag: "Kontributor #1 Nasional",
    metric: "657.113 ton tangkap / tahun",
    headline: "Bongkar harian paling padat membuat chat & telepon mudah tercecer",
    problemSolved:
      "Input suara atau teks sekali langsung memetakan jatah, revisi, dan antrean mitra secara terstruktur.",
    citationIds: ["kkp2025"],
    accent: "amber",
    labelOffset: { dx: -14, dy: -32, anchor: "end" },
  },
  {
    id: "jatim",
    regionName: "Pesisir Jawa Timur",
    shortLabel: "Jawa Timur",
    tag: "Kontributor #2 Nasional",
    metric: "548.487 ton tangkap / tahun",
    headline: "Pembeli batal membuat stok telat dialihkan dan rentan susut pascapanen",
    problemSolved:
      "Begitu mitra diam atau batal, Avisa otomatis memindahkan jatah ke mitra cadangan atau UMKM pengolah.",
    citationIds: ["kkp2025", "brin"],
    accent: "sky",
    labelOffset: { dx: 14, dy: 28, anchor: "start" },
  },
  {
    id: "sulsel",
    regionName: "Pesisir Sulawesi Selatan",
    shortLabel: "Sulawesi Selatan",
    tag: "Kontributor #3 Nasional",
    metric: "545.340 ton tangkap / tahun",
    headline: "Informasi harga terbatas memperkuat ketergantungan pada tengkulak lokal",
    problemSolved:
      "Setiap usulan penawaran menampilkan pembanding harga kemarin dan harga tengkulak lokal secara transparan.",
    citationIds: ["kkp2025", "jpisi2025"],
    accent: "emerald",
    labelOffset: { dx: 28, dy: 6, anchor: "start" },
  },
];

export const PROBLEM_STATS: readonly ProblemStat[] = [
  {
    id: "volume",
    label: "Produksi Tangkap RI 2025",
    value: "8,07 juta",
    unit: "ton",
    detail: "Naik 3,27% dibanding 2024; distribusi harian makin padat.",
    citationId: "kkp2025",
    regionId: "jateng",
    accentClass: "text-teal-bright",
  },
  {
    id: "temp",
    label: "Suhu Bongkar Ideal",
    value: "4,3 ± 0,28",
    unit: "°C",
    detail: "Acuan penanganan cepat ikan tongkol di dermaga Lampung.",
    citationId: "jppik2025",
    regionId: "lampung",
    accentClass: "text-sky-300",
  },
  {
    id: "loss",
    label: "Susut Bila Tertangani Baik",
    value: "0,24%",
    unit: "fisik",
    detail: "Susut mutu 0,37% dan finansial 0,14% saat alur rapi.",
    citationId: "jppik2025",
    regionId: "lampung",
    accentClass: "text-emerald-300",
  },
];

export const PROBLEM_REALITIES: readonly ProblemReality[] = [
  {
    id: "chat",
    title: "Chat & telepon tercecer",
    desc: "Jatah, revisi, dan pembeli batal mudah terlewat saat ramai bongkar.",
    regionId: "jateng",
    regionLabel: "Jawa Tengah",
    citationId: "kkp2025",
  },
  {
    id: "price",
    title: "Harga kurang transparan",
    desc: "Pelelang butuh acuan harga kemarin dan tengkulak lokal saat menawar.",
    regionId: "sulsel",
    regionLabel: "Sulawesi Selatan",
    citationId: "jpisi2025",
  },
  {
    id: "cancel",
    title: "Batal bikin stok telat dialihkan",
    desc: "Ikan cepat turun mutu bila jatah batal tidak segera ditawarkan ulang.",
    regionId: "jatim",
    regionLabel: "Jawa Timur",
    citationId: "brin",
  },
];

export const LOOP_PILLARS: readonly LoopPillar[] = [
  {
    num: "01",
    code: "DISTRIBUTE",
    title: "Input Sekali, Alokasi Berbasis Kesegaran",
    depthLabel: "-15m",
    zoneLabel: "Zona Dermaga",
    accentClass: "text-teal-300",
    accentHex: "#16B8B3",
    badgeClass: "bg-teal-bright/15 text-teal-200 border-teal-bright/40",
    summary:
      "Input suara atau teks langsung jadi batch terstruktur, diurutkan dari ikan yang paling cepat turun mutu.",
    chips: [
      "Grade A ke Resto & Pasar, Grade B ke UMKM",
      "Pembanding harga kemarin & tengkulak",
      "Antrean mitra & hitungan aturan server",
    ],
    telemetryTitle: "Prioritas Kesegaran Aktif",
    telemetryDetail: "Tongkol 120 kg · Grade A · 4 jam segar",
  },
  {
    num: "02",
    code: "COMMUNICATE",
    title: "Tawar & Nego Dalam Batas Izin",
    depthLabel: "-40m",
    zoneLabel: "Zona Terumbu",
    accentClass: "text-amber-300",
    accentHex: "#FBBF24",
    badgeClass: "bg-amber-400/15 text-amber-200 border-amber-300/40",
    summary:
      "Setelah Approval Gate dibuka, penawaran meluncur otomatis dan nego di luar batas langsung naik ke pelelang.",
    chips: [
      "Nego dalam batas izin dijawab otomatis",
      "Klaim sepihak & batas luar dieskalasikan",
      "Pengingat otomatis sebelum tenggat habis",
    ],
    telemetryTitle: "Approval Gate Pelelang",
    telemetryDetail: "Kendali penuh · 0 penawaran tanpa izin",
  },
  {
    num: "03",
    code: "LOCK DEAL",
    title: "Kunci Deal Transaksional Bebas Bentrok",
    depthLabel: "-70m",
    zoneLabel: "Zona Pelagis",
    accentClass: "text-emerald-300",
    accentHex: "#57B956",
    badgeClass: "bg-emerald-400/15 text-emerald-200 border-emerald-300/40",
    summary:
      "Reservasi stok berjalan lewat transaksi database atomik agar dua mitra tidak pernah menerima jatah yang sama.",
    chips: [
      "Kunci stok atomik bebas bentrok",
      "Catat timbang aktual & status piutang",
      "Koreksi selisih & jejak keputusan rapi",
    ],
    telemetryTitle: "Transaksi Atomik Terkunci",
    telemetryDetail: "Stok terikat · 0 bentrok jatah",
  },
  {
    num: "04",
    code: "ADAPT",
    title: "Alihkan Jatah Sebelum Mutu Jatuh",
    depthLabel: "-100m",
    zoneLabel: "Zona Palung",
    accentClass: "text-rose-300",
    accentHex: "#FB7185",
    badgeClass: "bg-rose-400/15 text-rose-200 border-rose-300/40",
    summary:
      "Saat mitra diam atau membatalkan, kuota langsung dialihkan ke cadangan atau diturunkan grade ke pengolah.",
    chips: [
      "Redistribusi cepat ke mitra berikutnya",
      "Turun grade ke Pindang, Abon & UMKM",
      "Laporan tutup hari kg terselamatkan",
    ],
    telemetryTitle: "Redistribusi Mutu Aktif",
    telemetryDetail: "Kuota dialihkan · Susut ditekan",
  },
];

export const PRODUCT_FEATURES: readonly ProductFeatureItem[] = [
  {
    id: "intake",
    num: "01",
    title: "Catat Tangkapan Suara & Teks",
    shortLabel: "Catat Tangkapan",
    moduleLabel: "Catat Tangkapan · Konfirmasi Baca Ulang",
    summary:
      "Rekam suara atau ketik hasil bongkar pagi, Avisa pecah jadi batch terstruktur lalu membacakan ulang sebelum disimpan.",
    highlights: [
      "Baca ulang angka, jenis ikan, dan grade",
      "Pisah batch Grade A, Grade B, dan kondisi es",
      "Koreksi cepat langsung sebelum masuk stok",
    ],
    videoWebmSrc: "/assets/videos/fitur-intake.webm",
    videoMp4Src: "/assets/videos/fitur-intake.mp4",
    posterSrc: "/assets/videos/fitur-intake-poster.webp",
    accentClass: "text-teal-300",
    badgeClass: "border-teal-bright/45 bg-teal-bright/15 text-teal-200",
  },
  {
    id: "alokasi",
    num: "02",
    title: "Alokasi Berbasis Kesegaran & Harga",
    shortLabel: "Rencana Alokasi",
    moduleLabel: "Rencana Alokasi · Prioritas Kesegaran",
    summary:
      "Prioritaskan batch paling cepat turun mutu ke kapasitas harian mitra lengkap dengan pembanding harga.",
    highlights: [
      "Urutkan dari sisa jam kesegaran terpendek",
      "Sertakan acuan harga kemarin & tengkulak",
      "Hitungan kilo dan kapasitas dijalankan server",
    ],
    videoWebmSrc: "/assets/videos/fitur-alokasi.webm",
    videoMp4Src: "/assets/videos/fitur-alokasi.mp4",
    posterSrc: "/assets/videos/fitur-alokasi-poster.webp",
    accentClass: "text-sky-300",
    badgeClass: "border-sky-300/45 bg-sky-400/15 text-sky-200",
  },
  {
    id: "nego",
    num: "03",
    title: "Approval Gate & Nego Terkendali",
    shortLabel: "Approval & Nego",
    moduleLabel: "Daftar Penawaran · Approval Gate",
    summary:
      "Penawaran baru terkirim setelah pelelang menyetujui. Nego dalam batas izin dijawab otomatis, sisanya naik ke pelelang.",
    highlights: [
      "Tidak ada penawaran keluar tanpa izin pelelang",
      "Eskalasi otomatis untuk nego di luar batas",
      "Pengingat sebelum tenggat respons habis",
    ],
    videoWebmSrc: "/assets/videos/fitur-nego.webm",
    videoMp4Src: "/assets/videos/fitur-nego.mp4",
    posterSrc: "/assets/videos/fitur-nego-poster.webp",
    accentClass: "text-amber-300",
    badgeClass: "border-amber-300/45 bg-amber-400/15 text-amber-200",
  },
  {
    id: "deal",
    num: "04",
    title: "Kunci Deal Atomik & Catatan Piutang",
    shortLabel: "Deal & Piutang",
    moduleLabel: "Transaksi · Kunci Stok Atomik",
    summary:
      "Transaksi database mengunci stok bebas bentrok sekaligus mencatat tiket ambil, timbang aktual, dan status piutang.",
    highlights: [
      "Satu jatah batch tidak pernah ganda ke dua mitra",
      "Tiket pengambilan dan catat timbang aktual",
      "Koreksi selisih timbang dan pelunasan rapi",
    ],
    videoWebmSrc: "/assets/videos/fitur-deal.webm",
    videoMp4Src: "/assets/videos/fitur-deal.mp4",
    posterSrc: "/assets/videos/fitur-deal-poster.webp",
    accentClass: "text-emerald-300",
    badgeClass: "border-emerald-300/45 bg-emerald-400/15 text-emerald-200",
  },
  {
    id: "adapt",
    num: "05",
    title: "Redistribusi Cepat & Laporan Harian",
    shortLabel: "Adaptasi & Laporan",
    moduleLabel: "Laporan Tutup Hari · Jejak Agent",
    summary:
      "Kuota mitra yang diam atau batal segera dialihkan ke cadangan atau pengolah UMKM, lalu dirangkum saat tutup hari.",
    highlights: [
      "Redistribusi cepat ke mitra cadangan berikutnya",
      "Penurunan grade ke pengolah pindang & UMKM",
      "Ringkasan kg terselamatkan, nilai, dan piutang",
    ],
    videoWebmSrc: "/assets/videos/fitur-adapt.webm",
    videoMp4Src: "/assets/videos/fitur-adapt.mp4",
    posterSrc: "/assets/videos/fitur-adapt-poster.webp",
    accentClass: "text-rose-300",
    badgeClass: "border-rose-300/45 bg-rose-400/15 text-rose-200",
  },
];

export const PRODUCT_READINESS_HIGHLIGHTS: readonly ReadinessHighlight[] = [
  {
    id: "browser",
    title: "Langsung dari Peramban",
    desc: "Pelelang dan mitra cukup membuka web di ponsel, tablet, atau komputer tanpa perlu memasang aplikasi tambahan.",
  },
  {
    id: "control",
    title: "Kendali Penuh Pelelang",
    desc: "Approval Gate menahan penawaran sebelum disetujui, dan perhitungan stok maupun harga dijalankan aturan server.",
  },
  {
    id: "channel",
    title: "Portal Mitra & Kanal Pesan",
    desc: "Mitra dapat menerima, menolak, atau menawar langsung dari Portal Mitra maupun kanal pesan yang ditautkan.",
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
      "Bukan. Avisa berfokus pada operasional alokasi tangkapan TPI: pencatatan batch, penawaran ke mitra, negosiasi terkendali, penguncian stok transaksional, pencatatan piutang, hingga redistribusi saat ada pembatalan. Pemrosesan pembayaran, armada logistik, maupun jual-beli marketplace terbuka tidak dijalankan di dalam Avisa.",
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
    id: "channel-wa-telegram",
    category: "umum",
    categoryLabel: "Umum",
    question: "Bagaimana mitra menerima penawaran lewat WhatsApp atau Telegram?",
    answer:
      "Mitra cukup menautkan nomor WhatsApp atau akun Telegram melalui halaman Pengaturan di Portal Mitra. Setelah aktif, penawaran masuk langsung dikirim ke chat dan mitra dapat membalas terima, tolak, atau nego dengan bahasa sehari-hari sambil tetap tersinkron ke papan pelelang.",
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
    id: "weight-diff",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana bila berat ikan saat ditimbang di dermaga berbeda dari kesepakatan?",
    answer:
      "Selisih timbang aktual dapat langsung dicatat saat serah terima di dermaga. Setelah dikonfirmasi pelelang, subtotal transaksi, sisa stok, dan catatan piutang mitra otomatis terkoreksi tanpa perlu hitung ulang manual.",
  },
  {
    id: "partner-timeout",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana jika mitra diam melewati batas waktu atau membatalkan?",
    answer:
      "Kuota otomatis dialihkan ke mitra cadangan yang kapasitasnya tersedia, atau diturunkan grade-nya ke pengolah sebelum mutu ikan turun. Semua perubahan dan alasan tercatat di laporan tutup hari.",
  },
];
